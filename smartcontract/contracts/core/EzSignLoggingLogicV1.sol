// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IEzSignLogging} from "../interfaces/IEzSignLogging.sol";
import {IAccessControlManager} from "../interfaces/IAccessControlManager.sol";
import {INonceRegistry} from "../interfaces/INonceRegistry.sol";
import {IAuditRecordLedger} from "../interfaces/IAuditRecordLedger.sol";
import {SignatureValidator} from "../libraries/SignatureValidator.sol";

/// @title EzSignLoggingLogicV1
/// @author EzSign Team
/// @notice Implementasi logika bisnis inti untuk sistem logging audit EzSign
/// @dev Kontrak ini dirancang untuk digunakan di balik EIP-1967 Transparent Proxy.
///      Menerapkan Checks-Effects-Interactions (CEI) secara ketat.
///      ReentrancyGuard manual diterapkan karena ada interaksi lintas kontrak.
///
/// Alur:
///   1. CHECKS  — validasi akses, timestamp, nonce (read-only), signature
///   2. EFFECTS — consume nonce, create record, increment counter
///   3. INTERACTIONS — emit events (terakhir)
///
/// Dependency Injection via immutable (dikunci saat deploy implementation):
///   - NonceRegistry: pelacakan nonce anti-replay
///   - AccessControlManager: RBAC terisolasi
///   - AuditRecordLedger: ledger catatan audit
contract EzSignLoggingLogicV1 is IEzSignLogging {
    using SignatureValidator for bytes;

    // ═══════════════════════════════════════════════════════════════
    //                       CONSTANTS
    // ═══════════════════════════════════════════════════════════════

    /// @notice Versi kontrak — dicatat di setiap event LogSaved
    string public constant CONTRACT_VERSION = "1.0.0";

    /// @notice Buffer deadline signature — toleransi clock drift 5 menit
    uint256 public constant SIGNATURE_DEADLINE_BUFFER = 5 minutes;

    /// @notice Maksimum window expiry ke depan (7 hari)
    uint256 public constant MAX_EXPIRY_WINDOW = 7 days;

    /// @notice Batas maksimum absolut untuk batch size
    uint256 public constant ABSOLUTE_MAX_BATCH = 200;

    // ═══════════════════════════════════════════════════════════════
    //                    REENTRANCY GUARD
    // ═══════════════════════════════════════════════════════════════

    uint256 private constant _NOT_ENTERED = 1;
    uint256 private constant _ENTERED = 2;
    uint256 private _reentrancyStatus;

    modifier nonReentrant() {
        if (_reentrancyStatus == _ENTERED) {
            revert EZL_Paused(); // reuse error untuk efisiensi bytecode
        }
        _reentrancyStatus = _ENTERED;
        _;
        _reentrancyStatus = _NOT_ENTERED;
    }

    // ═══════════════════════════════════════════════════════════════
    //                 IMMUTABLE DEPENDENCIES
    // ═══════════════════════════════════════════════════════════════

    /// @notice Kontrak NonceRegistry — pelacakan nonce anti-replay
    INonceRegistry public immutable nonceRegistry;

    /// @notice Kontrak AccessControlManager — RBAC terisolasi
    IAccessControlManager public immutable accessControl;

    /// @notice Kontrak AuditRecordLedger — ledger catatan audit
    IAuditRecordLedger public immutable auditLedger;

    // ═══════════════════════════════════════════════════════════════
    //                     PROXY STORAGE
    // ═══════════════════════════════════════════════════════════════
    //  Semua state mutable disimpan di proxy storage, bukan di sini.
    //  Layout ini harus konsisten antar versi untuk upgradeability.

    /// @notice Domain separator EIP-712 — di-cache, recompute saat chainId berubah
    bytes32 private _cachedDomainSeparator;
    uint256 private _cachedChainId;

    /// @notice Total catatan audit yang berhasil direkam
    uint256 public totalAuditsRecorded;

    /// @notice Maksimum ukuran batch (configurable oleh admin)
    uint256 public maxBatchSize;

    /// @notice Emergency timestamp freeze flag
    bool public timestampFrozen;

    /// @notice Pause flag utama
    bool private _paused;

    /// @dev Reserved storage gap untuk upgrade masa depan (EIP-7201 simplified)
    uint256[44] private __gap;

    // ═══════════════════════════════════════════════════════════════
    //                       MODIFIERS
    // ═══════════════════════════════════════════════════════════════

    modifier whenNotPaused() {
        if (_paused) revert EZL_Paused();
        _;
    }

    modifier onlyWorker() {
        if (!accessControl.isWorker(msg.sender)) revert EZL_NotWorker();
        _;
    }

    modifier onlyAdmin() {
        if (accessControl.admin() != msg.sender) revert EZL_NotAdmin();
        _;
    }

    // ═══════════════════════════════════════════════════════════════
    //                     CONSTRUCTOR
    // ═══════════════════════════════════════════════════════════════

    /// @param _nonceRegistry Alamat kontrak NonceRegistry
    /// @param _accessControl Alamat kontrak AccessControlManager
    /// @param _auditLedger Alamat kontrak AuditRecordLedger
    constructor(
        address _nonceRegistry,
        address _accessControl,
        address _auditLedger
    ) {
        if (_nonceRegistry == address(0)) revert EZL_ZeroAddress();
        if (_accessControl == address(0)) revert EZL_ZeroAddress();
        if (_auditLedger == address(0)) revert EZL_ZeroAddress();

        nonceRegistry = INonceRegistry(_nonceRegistry);
        accessControl = IAccessControlManager(_accessControl);
        auditLedger = IAuditRecordLedger(_auditLedger);

        // Inisialisasi reentrancy status
        _reentrancyStatus = _NOT_ENTERED;
    }

    // ═══════════════════════════════════════════════════════════════
    //                    INITIALIZATION
    // ═══════════════════════════════════════════════════════════════

    /// @notice Inisialisasi state proxy — dipanggil sekali setelah deploy proxy
    /// @param initialMaxBatchSize Ukuran batch maksimum awal
    function initialize(uint256 initialMaxBatchSize) external {
        // Guard: hanya bisa dipanggil sekali (cek admin belum di-set dan batchSize 0)
        if (maxBatchSize != 0) revert EZL_Paused();
        if (initialMaxBatchSize == 0 || initialMaxBatchSize > ABSOLUTE_MAX_BATCH) {
            revert EZL_BatchTooLarge(initialMaxBatchSize, ABSOLUTE_MAX_BATCH);
        }

        maxBatchSize = initialMaxBatchSize;
        _reentrancyStatus = _NOT_ENTERED;

        // Cache domain separator
        _cachedChainId = block.chainid;
        _cachedDomainSeparator = SignatureValidator.computeDomainSeparator(
            "EzSignLogging", CONTRACT_VERSION, address(this)
        );
    }

    // ═══════════════════════════════════════════════════════════════
    //               CORE: RECORD VERIFICATION
    // ═══════════════════════════════════════════════════════════════

    /// @inheritdoc IEzSignLogging
    function recordVerification(
        VerificationPayload calldata payload,
        bytes calldata clientSignature,
        bytes calldata guarantorSignature
    ) external override whenNotPaused onlyWorker nonReentrant returns (bytes32 auditId) {
        auditId = _processVerification(payload, clientSignature, guarantorSignature);
    }

    /// @inheritdoc IEzSignLogging
    function recordVerificationBatch(
        VerificationPayload[] calldata payloads,
        bytes[] calldata clientSignatures,
        bytes[] calldata guarantorSignatures
    ) external override whenNotPaused onlyWorker nonReentrant returns (bytes32[] memory auditIds) {
        uint256 len = payloads.length;

        // Validasi batch
        if (len == 0) revert EZL_EmptyBatch();
        if (len > maxBatchSize) revert EZL_BatchTooLarge(len, maxBatchSize);
        if (len != clientSignatures.length || len != guarantorSignatures.length) {
            revert EZL_EmptyBatch(); // array length mismatch
        }

        auditIds = new bytes32[](len);

        for (uint256 i; i < len;) {
            auditIds[i] = _processVerification(
                payloads[i],
                clientSignatures[i],
                guarantorSignatures[i]
            );
            unchecked { ++i; }
        }

        emit BatchLogSaved(len, msg.sender, uint64(block.timestamp), CONTRACT_VERSION);
    }

    // ═══════════════════════════════════════════════════════════════
    //               CORE: REVOCATION
    // ═══════════════════════════════════════════════════════════════

    /// @inheritdoc IEzSignLogging
    function revokeAuditRecord(
        bytes32 auditId,
        string calldata reason
    ) external override whenNotPaused onlyAdmin nonReentrant {
        auditLedger.revokeRecord(auditId, reason);
    }

    /// @inheritdoc IEzSignLogging
    function batchRevokeAuditRecords(
        bytes32[] calldata auditIds,
        string calldata reason
    ) external override whenNotPaused onlyAdmin nonReentrant {
        auditLedger.batchRevokeRecords(auditIds, reason);
    }

    // ═══════════════════════════════════════════════════════════════
    //               ADMIN: EMERGENCY & CONFIG
    // ═══════════════════════════════════════════════════════════════

    /// @inheritdoc IEzSignLogging
    function toggleTimestampFreeze() external override onlyAdmin {
        timestampFrozen = !timestampFrozen;
        emit TimestampFreezeToggled(timestampFrozen, msg.sender);
    }

    /// @inheritdoc IEzSignLogging
    function setMaxBatchSize(uint256 newSize) external override onlyAdmin {
        if (newSize == 0 || newSize > ABSOLUTE_MAX_BATCH) {
            revert EZL_BatchTooLarge(newSize, ABSOLUTE_MAX_BATCH);
        }
        uint256 oldSize = maxBatchSize;
        maxBatchSize = newSize;
        emit MaxBatchSizeUpdated(oldSize, newSize, msg.sender);
    }

    /// @notice Toggle pause — emergency stop
    function togglePause() external onlyAdmin {
        _paused = !_paused;
    }

    /// @notice Cek apakah kontrak paused
    function isPaused() external view returns (bool) {
        return _paused;
    }

    // ═══════════════════════════════════════════════════════════════
    //              INTERNAL: VERIFICATION LOGIC
    // ═══════════════════════════════════════════════════════════════

    /// @dev Proses satu verifikasi — CEI pattern ketat
    /// FASE CHECKS → FASE EFFECTS → FASE INTERACTIONS
    function _processVerification(
        VerificationPayload calldata payload,
        bytes calldata clientSignature,
        bytes calldata guarantorSignature
    ) internal returns (bytes32 auditId) {
        // ══════════════════════════════════════════════════════════
        // FASE CHECKS (nol mutasi state, nol interaksi eksternal)
        // ══════════════════════════════════════════════════════════

        // C1. Validasi input dasar
        if (payload.userHash == bytes32(0)) revert EZL_ZeroHash();
        if (payload.dataHash == bytes32(0)) revert EZL_ZeroHash();
        if (payload.guarantor == address(0)) revert EZL_ZeroAddress();

        // C2. Validasi timestamp
        if (timestampFrozen) revert EZL_TimestampFrozen();

        // C2a. Expiry timestamp harus di masa depan (dengan buffer clock drift)
        if (block.timestamp > payload.expiryTimestamp + SIGNATURE_DEADLINE_BUFFER) {
            revert EZL_ExpiredTimestamp(payload.expiryTimestamp, block.timestamp);
        }

        // C2b. Expiry timestamp tidak boleh terlalu jauh ke depan
        if (payload.expiryTimestamp > block.timestamp + MAX_EXPIRY_WINDOW) {
            revert EZL_InvalidExpiryWindow(payload.expiryTimestamp, block.timestamp + MAX_EXPIRY_WINDOW);
        }

        // C3. Validasi guarantor terdaftar (staticcall READ-ONLY)
        if (!accessControl.isGuarantor(payload.guarantor)) {
            revert EZL_InvalidSignature("guarantor not authorized");
        }

        // C4. Cek nonce belum dipakai (staticcall READ-ONLY)
        if (nonceRegistry.isNonceUsed(
            payload.userHash,
            uint8(INonceRegistry.NonceDomain.VERIFICATION),
            payload.nonce
        )) {
            revert EZL_DuplicateAuditId(payload.userHash); // nonce already consumed
        }

        // C5. Validasi signature — EIP-712 typed data
        bytes32 domainSep = _getDomainSeparator();
        bytes32 structHash = SignatureValidator.hashVerificationPayload(
            payload.userHash,
            payload.dataHash,
            payload.nonce,
            payload.expiryTimestamp,
            payload.guarantor
        );
        bytes32 digest = SignatureValidator.computeTypedDataHash(domainSep, structHash);

        // C5a. Verifikasi guarantor signature
        SignatureValidator.verifySignature(digest, guarantorSignature, payload.guarantor);

        // C5b. Recover client signer (client bisa siapa saja yang menandatangani payload)
        address clientSigner = SignatureValidator.recoverSigner(digest, clientSignature);
        if (clientSigner == address(0)) revert EZL_InvalidSignature("client zero address");

        // ══════════════════════════════════════════════════════════
        // FASE EFFECTS (mutasi state — urutan tidak boleh dibalik)
        // ══════════════════════════════════════════════════════════

        // E1. Compute audit ID (deterministik, unik)
        auditId = keccak256(
            abi.encodePacked(
                payload.userHash,
                payload.dataHash,
                payload.nonce,
                block.chainid
            )
        );

        // E2. Consume nonce — LOCK DULU (anti-replay)
        nonceRegistry.consumeNonce(
            payload.userHash,
            uint8(INonceRegistry.NonceDomain.VERIFICATION),
            payload.nonce
        );

        // E3. Create audit record di ledger
        auditLedger.createRecord(auditId, payload.userHash, payload.dataHash, msg.sender);

        // E4. Increment counter
        unchecked { totalAuditsRecorded++; }

        // ══════════════════════════════════════════════════════════
        // FASE INTERACTIONS (emit events terakhir)
        // ══════════════════════════════════════════════════════════

        // I1. Emit LogSaved event
        emit LogSaved(
            auditId,
            payload.userHash,
            payload.dataHash,
            payload.guarantor,
            payload.nonce,
            uint64(block.timestamp),
            CONTRACT_VERSION
        );
    }

    // ═══════════════════════════════════════════════════════════════
    //              INTERNAL: DOMAIN SEPARATOR CACHE
    // ═══════════════════════════════════════════════════════════════

    /// @dev Mengembalikan domain separator — recompute jika chainId berubah (fork guard)
    function _getDomainSeparator() internal returns (bytes32) {
        if (block.chainid != _cachedChainId) {
            _cachedChainId = block.chainid;
            _cachedDomainSeparator = SignatureValidator.computeDomainSeparator(
                "EzSignLogging", CONTRACT_VERSION, address(this)
            );
        }
        return _cachedDomainSeparator;
    }

    /// @notice Mengembalikan domain separator saat ini (view)
    function domainSeparator() external view returns (bytes32) {
        if (block.chainid != _cachedChainId) {
            return SignatureValidator.computeDomainSeparator(
                "EzSignLogging", CONTRACT_VERSION, address(this)
            );
        }
        return _cachedDomainSeparator;
    }
}
