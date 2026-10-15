// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title IEzSignLogging
/// @notice Interface publik utama untuk sistem logging EzSign
interface IEzSignLogging {
    // ═══════════════════════════════════════════════════════════════
    //                          ERRORS
    // ═══════════════════════════════════════════════════════════════
    error EZL_Paused();
    error EZL_NotWorker();
    error EZL_NotAdmin();
    error EZL_ExpiredTimestamp(uint256 expiry, uint256 current);
    error EZL_InvalidSignature(string reason);
    error EZL_ZeroAddress();
    error EZL_ZeroHash();
    error EZL_EmptyBatch();
    error EZL_BatchTooLarge(uint256 size, uint256 maxSize);
    error EZL_DuplicateAuditId(bytes32 auditId);
    error EZL_TimestampFrozen();
    error EZL_InvalidExpiryWindow(uint256 expiry, uint256 maxFuture);

    // ═══════════════════════════════════════════════════════════════
    //                          STRUCTS
    // ═══════════════════════════════════════════════════════════════

    /// @notice Payload verifikasi yang diterima dari middleware/klien
    struct VerificationPayload {
        bytes32 userHash;           // Hash pseudonim pengguna
        bytes32 dataHash;           // Hash data yang diverifikasi
        uint256 nonce;              // Nonce anti-replay
        uint256 expiryTimestamp;    // Batas waktu validitas signature
        address guarantor;          // Alamat penjamin (guarantor)
    }

    // ═══════════════════════════════════════════════════════════════
    //                          EVENTS
    // ═══════════════════════════════════════════════════════════════

    /// @notice Event utama — dicatat setiap kali verifikasi berhasil dilog
    event LogSaved(
        bytes32 indexed auditId,
        bytes32 indexed userHash,
        bytes32 dataHash,
        address indexed guarantor,
        uint256 nonce,
        uint64 timestamp,
        string contractVersion
    );

    /// @notice Event saat batch verifikasi diproses
    event BatchLogSaved(
        uint256 count,
        address indexed worker,
        uint64 timestamp,
        string contractVersion
    );

    event TimestampFreezeToggled(bool frozen, address indexed toggledBy);
    event MaxBatchSizeUpdated(uint256 oldSize, uint256 newSize, address indexed updatedBy);

    // ═══════════════════════════════════════════════════════════════
    //                       VIEW FUNCTIONS
    // ═══════════════════════════════════════════════════════════════
    function CONTRACT_VERSION() external view returns (string memory);
    function maxBatchSize() external view returns (uint256);
    function timestampFrozen() external view returns (bool);
    function totalAuditsRecorded() external view returns (uint256);
    function SIGNATURE_DEADLINE_BUFFER() external view returns (uint256);

    // ═══════════════════════════════════════════════════════════════
    //                     MUTATIVE FUNCTIONS
    // ═══════════════════════════════════════════════════════════════

    /// @notice Catat satu verifikasi
    function recordVerification(
        VerificationPayload calldata payload,
        bytes calldata clientSignature,
        bytes calldata guarantorSignature
    ) external returns (bytes32 auditId);

    /// @notice Catat batch verifikasi
    function recordVerificationBatch(
        VerificationPayload[] calldata payloads,
        bytes[] calldata clientSignatures,
        bytes[] calldata guarantorSignatures
    ) external returns (bytes32[] memory auditIds);

    /// @notice Cabut satu catatan audit
    function revokeAuditRecord(
        bytes32 auditId,
        string calldata reason
    ) external;

    /// @notice Cabut batch catatan audit
    function batchRevokeAuditRecords(
        bytes32[] calldata auditIds,
        string calldata reason
    ) external;

    /// @notice Toggle freeze timestamp (emergency)
    function toggleTimestampFreeze() external;

    /// @notice Update max batch size
    function setMaxBatchSize(uint256 newSize) external;
}
