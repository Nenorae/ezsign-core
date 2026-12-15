#!/usr/bin/env node
'use strict';

const { URL } = require('node:url');
const {
  CONFIG,
  TestReporter,
  validateExternalUrl,
  httpRequest,
  rpcCall,
  graphqlQuery,
  calculateLatencyStats
} = require('./_common_ext');

async function main() {
  const reporter = new TestReporter(
    'FASE_2_04_EXT_QRYPSCAN_EXPLORER_AUDIT',
    '04_ext_qrypscan_explorer_audit.json'
  );

  console.log('=== [04] EXTERNAL QRYPSCAN EXPLORER & GRAPHQL AUDIT ===');
  console.log(`  Explorer URL : ${CONFIG.explorerUrl}`);
  console.log(`  GraphQL URL  : ${CONFIG.graphqlUrl}`);
  console.log(`  RPC URL      : ${CONFIG.rpcUrl}`);

  const vExp = validateExternalUrl(CONFIG.explorerUrl, ['https:']);
  const vGql = validateExternalUrl(CONFIG.graphqlUrl, ['https:']);
  reporter.check(vExp.valid, 'Target EXTERNAL_EXPLORER_URL memakai HTTPS publik non-loopback', CONFIG.explorerUrl);
  reporter.check(vGql.valid, 'Target EXTERNAL_GRAPHQL_URL memakai HTTPS publik non-loopback', CONFIG.graphqlUrl);

  // 1. Audit seluruh halaman QrypScan Frontend
  const routes = ['/', '/audits', '/monitor', '/blocks', '/transactions', '/contracts'];
  const pageResults = [];
  const scriptPaths = new Set();
  const htmlInternalRefs = [];
  const ssrDataIssues = [];

  for (const route of routes) {
    const res = await httpRequest(`${CONFIG.explorerUrl}${route}`, { timeoutMs: 8000 });
    pageResults.push({ route, status: res.status, durationMs: res.durationMs, networkError: res.networkError || null });

    if (res.status === 200 && res.rawText) {
      const scriptMatches = res.rawText.matchAll(/src="(\/_next\/static\/[^"]+\.js[^"]*)"/g);
      for (const m of scriptMatches) {
        scriptPaths.add(m[1]);
      }

      // Cek apakah HTML mengandung call API internal
      const badHtmlMatches = res.rawText.match(/https?:\/\/(?:localhost|127\.0\.0\.1|100\.73\.28\.17)(?::\d+)?/g);
      if (badHtmlMatches) {
        htmlInternalRefs.push({ route, refs: [...new Set(badHtmlMatches)] });
      }

      // Cek SSR __NEXT_DATA__ khusus /blocks, /transactions, /contracts
      const nextDataMatch = res.rawText.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
      if (nextDataMatch) {
        try {
          const parsed = JSON.parse(nextDataMatch[1]);
          const props = parsed?.props?.pageProps || {};
          if (route === '/blocks' && (props.initialData?.totalCount ?? 0) === 0) {
            ssrDataIssues.push('/blocks SSR totalCount=0 (kemungkinan fetch SSR ke GraphQL publik gagal)');
          }
          if (route === '/transactions' && (props.initialData?.totalCount ?? 0) === 0) {
            ssrDataIssues.push('/transactions SSR totalCount=0 (kemungkinan fetch SSR ke GraphQL publik gagal)');
          }
        } catch {}
      }
    }
  }

  const pagesOk = pageResults.every((p) => p.status === 200);
  reporter.check(
    pagesOk,
    `Seluruh halaman QrypScan Explorer (${routes.join(', ')}) merespons HTTP 200 OK`,
    JSON.stringify(pageResults.map((p) => ({ route: p.route, status: p.status, err: p.networkError })))
  );

  // 2. Scan seluruh chunk JS Next.js yang dimuat halaman explorer
  const chunkBaseOrigin = (() => {
    try {
      return new URL(CONFIG.explorerUrl).origin;
    } catch {
      return CONFIG.explorerUrl;
    }
  })();

  const chunkScan = {
    checkedChunks: 0,
    failedChunks: [],
    has100732817: [],
    hasActiveLocalEndpoints: [],
    informationalHelpStrings: [],
    embeddedPublicGraphqlUrls: []
  };

  for (const sp of scriptPaths) {
    const chunkUrl = `${chunkBaseOrigin}${sp}`;
    const cRes = await httpRequest(chunkUrl, { timeoutMs: 8000 });
    chunkScan.checkedChunks++;
    if (cRes.status !== 200 || !cRes.rawText) {
      chunkScan.failedChunks.push({ path: sp, status: cRes.status, err: cRes.networkError });
      continue;
    }
    if (cRes.rawText.includes('100.73.28.17')) {
      chunkScan.has100732817.push(sp);
    }
    // Cek panggilan endpoint API/GraphQL aktif yang masih mengarah ke localhost/127.0.0.1
    const activeBadUrls = cRes.rawText.match(/https?:\/\/(?:localhost|127\.0\.0\.1)(?::(?:3000|3001|4000))?(?:\/graphql|\/api\/v1)?/g) || [];
    const activeClientRefs = [];
    const infoHelpRefs = [];
    for (const u of [...new Set(activeBadUrls)]) {
      // Abaikan string instruksi CLI statis pada ErrorInspectorDrawer (mis. "curl -s http://127.0.0.1:8200...")
      const escaped = u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const isOnlyHelpCmd = new RegExp(`curl[^"'\`]{0,40}${escaped}`).test(cRes.rawText) &&
        !new RegExp(`(?:uri|fetch|HttpLink|url)\\s*[:(]\\s*["'\`]${escaped}`).test(cRes.rawText);
      if (isOnlyHelpCmd) infoHelpRefs.push(u);
      else if (u.includes(':3000') || u.includes(':4000') || u.includes(':3001') || u.includes('/graphql')) {
        activeClientRefs.push(u);
      }
    }
    if (activeClientRefs.length) {
      chunkScan.hasActiveLocalEndpoints.push({ path: sp, matches: activeClientRefs });
    }
    if (infoHelpRefs.length) {
      chunkScan.informationalHelpStrings.push({ path: sp, matches: infoHelpRefs });
    }
    const pubMatches = cRes.rawText.match(/https:\/\/[a-z0-9.-]+\/graphql/gi);
    if (pubMatches) {
      for (const m of pubMatches) {
        if (!chunkScan.embeddedPublicGraphqlUrls.includes(m)) {
          chunkScan.embeddedPublicGraphqlUrls.push(m);
        }
      }
    }
  }

  let expectedGraphqlOrigin = '';
  try {
    expectedGraphqlOrigin = new URL(CONFIG.graphqlUrl).origin;
  } catch {}

  if (scriptPaths.size > 0) {
    reporter.check(
      chunkScan.checkedChunks > 0 && chunkScan.failedChunks.length === 0,
      'Seluruh bundle asset JS Next.js (_next/static/*.js) dapat diunduh 200 OK',
      `checked=${chunkScan.checkedChunks}, failed=${chunkScan.failedChunks.length}`
    );
    reporter.check(
      chunkScan.has100732817.length === 0 && htmlInternalRefs.length === 0,
      '0 kemunculan IP internal 100.73.28.17 pada HTML & seluruh JS bundle',
      `chunk100=${chunkScan.has100732817.length}, htmlInternal=${JSON.stringify(htmlInternalRefs)}`
    );
    const hasHttpsGraphql = chunkScan.embeddedPublicGraphqlUrls.some((u) =>
      expectedGraphqlOrigin.startsWith('https://') ? u.startsWith(expectedGraphqlOrigin) : u.startsWith('https://')
    );
    reporter.check(
      chunkScan.hasActiveLocalEndpoints.length === 0 && hasHttpsGraphql,
      'Bundle JS tidak menanam fallback localhost:4000/3000 aktif & memakai URL GraphQL HTTPS publik',
      `activeLocal=${JSON.stringify(chunkScan.hasActiveLocalEndpoints)}, embeddedHttps=${JSON.stringify(chunkScan.embeddedPublicGraphqlUrls)}, helpStrings=${JSON.stringify(chunkScan.informationalHelpStrings)}`
    );
    reporter.check(
      ssrDataIssues.length === 0,
      'SSR halaman /blocks & /transactions menerima data non-kosong dari GraphQL',
      ssrDataIssues.length ? ssrDataIssues.join('; ') : 'SSR data valid'
    );
  } else {
    reporter.check(false, 'Audit bundle asset JS Next.js (_next/static) bebas localhost/100.73.28.17', 'Dibatalkan karena halaman explorer gagal diunduh');
  }

  // 3. Uji Query Berat GraphQL & Dynamic Detail Routes + Akurasi Monitoring Health
  const gqlPing = await httpRequest(CONFIG.graphqlUrl, {
    method: 'POST',
    body: { query: '{ __typename }' },
    timeoutMs: 6000
  });
  if (gqlPing.networkError || gqlPing.status !== 200) {
    reporter.check(
      false,
      'Uji query berat QrypScan GraphQL & akurasi systemHealth',
      gqlPing.networkError || `HTTP ${gqlPing.status}`
    );
    const summary = reporter.summarize();
    process.exit(summary.failed === 0 ? 0 : 1);
  }

  const heavyLatencies = [];
  let heavySample = null;
  let heavyErrors = 0;

  const HEAVY_QUERY = `
    query HeavyAuditStress {
      latestAuditEvents(limit: 100, offset: 0) {
        txHash
        blockNumber
        eventName
        auditId
        userHash
        nonce
      }
      transactionsPaginated(page: 1, limit: 50) {
        totalCount
        transactions {
          hash
          blockNumber
          fromAddress
          toAddress
        }
      }
      blocksPaginated(page: 1, limit: 20) {
        totalCount
        blocks {
          number
          hash
          transactionCount
        }
      }
      auditStats {
        totalAudits
        confirmedAudits
        totalUniqueUsers
      }
    }
  `;

  // Sequential warmup + 10 concurrent heavy queries
  try {
    const first = await graphqlQuery(HEAVY_QUERY);
    heavyLatencies.push(first.durationMs);
    heavySample = first.data;

    const burst = await Promise.all(
      Array.from({ length: 10 }, () => graphqlQuery(HEAVY_QUERY))
    );
    for (const r of burst) {
      heavyLatencies.push(r.durationMs);
    }
  } catch (err) {
    heavyErrors++;
    console.error('  [Heavy GraphQL Error]', err.message);
  }

  reporter.check(
    heavyErrors === 0 &&
      (heavySample?.latestAuditEvents?.length || 0) > 0 &&
      (heavySample?.transactionsPaginated?.transactions?.length || 0) > 0,
    'Query berat GraphQL (latestAuditEvents(100) + transactionsPaginated(50) + blocksPaginated(20) x10 paralel) sukses 0 error',
    `audits=${heavySample?.latestAuditEvents?.length || 0}, txs=${heavySample?.transactionsPaginated?.totalCount || 0}, stats=${JSON.stringify(heavySample?.auditStats || {})}`
  );

  // Dynamic detail routes check (/tx/:hash, /block/:num, /audit/:id)
  const anyPage200 = pageResults.some((p) => p.status === 200);
  if (anyPage200 && heavySample) {
    const sampleTx = heavySample.transactionsPaginated?.transactions?.[0]?.hash;
    const sampleBlock = heavySample.blocksPaginated?.blocks?.[0]?.number;
    const sampleAudit = heavySample.latestAuditEvents?.[0]?.auditId;
    const detailChecks = [];
    if (sampleTx) detailChecks.push(httpRequest(`${CONFIG.explorerUrl}/tx/${sampleTx}`, { timeoutMs: 8000 }));
    if (sampleBlock != null) detailChecks.push(httpRequest(`${CONFIG.explorerUrl}/block/${sampleBlock}`, { timeoutMs: 8000 }));
    if (sampleAudit) detailChecks.push(httpRequest(`${CONFIG.explorerUrl}/audit/${sampleAudit}`, { timeoutMs: 8000 }));
    const detailResponses = await Promise.all(detailChecks);
    reporter.check(
      detailResponses.length === 3 && detailResponses.every((r) => r.status === 200),
      'Rute detail dinamis Explorer (/tx/:hash, /block/:num, /audit/:id) semua merespons HTTP 200 OK',
      detailResponses.map((r) => r.status).join(',')
    );
  }

  // Monitoring Health Pipeline Accuracy
  const { data: monData, durationMs: monDur } = await graphqlQuery(`
    query MonitorHealthCheck {
      systemHealth {
        besu { status blockHeight peerCount latencyMs error }
        vault { status latencyMs error }
        rabbitmq { status queueReady queueUnacked dlqCount error }
        redis { status latencyMs error }
        txWorker { status lastHeartbeat error }
        middleware { status latencyMs error }
        syncLag
        syncStatus
      }
      pipelineSummary {
        queued
        submitted
        confirmed
        failed
        stuck
        avgDurationMs
      }
      pipelineMonitor(limit: 10) {
        correlationId
        status
        clientType
      }
    }
  `);
  heavyLatencies.push(monDur);

  const sh = monData?.systemHealth;
  const serviceStatuses = [
    ['besu', sh?.besu],
    ['vault', sh?.vault],
    ['rabbitmq', sh?.rabbitmq],
    ['redis', sh?.redis],
    ['txWorker', sh?.txWorker],
    ['middleware', sh?.middleware]
  ];
  const downServices = serviceStatuses
    .filter(([, s]) => s?.status !== 'UP')
    .map(([name, s]) => `${name}:${s?.status || 'MISSING'}${s?.error ? `(${s.error})` : ''}`);
  const allSixUp = downServices.length === 0;

  let rpcHeightMatch = false;
  let rpcHeight = null;
  try {
    const hex = await rpcCall('eth_blockNumber', []);
    rpcHeight = parseInt(hex, 16);
    const healthHeight = parseInt(sh?.besu?.blockHeight || '0', 10);
    rpcHeightMatch = Math.abs(rpcHeight - healthHeight) <= 2;
  } catch {}

  const healthDetail = `besu=${sh?.besu?.blockHeight}/rpc=${rpcHeight}, peers=${sh?.besu?.peerCount}, syncLag=${sh?.syncLag}, status=${sh?.syncStatus}, dlq=${sh?.rabbitmq?.dlqCount}${downServices.length ? `, down=[${downServices.join('; ')}]` : ', down=none'}`;
  reporter.check(
    allSixUp && sh?.syncStatus === 'SYNCED' && Number(sh?.syncLag ?? 999) <= 2 && rpcHeightMatch,
    'Akurasi monitoring systemHealth: 6/6 layanan UP, syncStatus=SYNCED, syncLag<=2, & cocok dengan RPC eth_blockNumber',
    healthDetail
  );
  reporter.check(
    Boolean(monData?.pipelineSummary) && Array.isArray(monData?.pipelineMonitor),
    'Query pipelineSummary & pipelineMonitor mengembalikan metrik agregat valid',
    JSON.stringify(monData?.pipelineSummary)
  );

  reporter.setMetric('pageResults', pageResults);
  reporter.setMetric('chunkScan', chunkScan);
  reporter.setMetric('graphqlHeavyLatencyMs', calculateLatencyStats(heavyLatencies));
  reporter.setMetric('systemHealth', sh);

  const summary = reporter.summarize();
  process.exit(summary.failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[FATAL 04]', err);
  process.exit(1);
});
