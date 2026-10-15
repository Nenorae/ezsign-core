// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IAuditRecordLedger} from "../interfaces/IAuditRecordLedger.sol";

/// @title AuditRecordLedger
/// @author EzSign Team
/// @notice Ledger catatan audit terisolasi — single source of truth untuk status audit
/// @dev Menyimpan seluruh AuditRecord dan mengelola lifecycle (create → revoke).
///      Mendukung batch revocation untuk kebutuhan regulasi massal.
contract AuditRecordLedger is IAuditRecordLedger {
    // ═══════════════════════════════════════════════════════════════
    //                         STATE
    // ═══════════════════════════════════════════════════════════════

    /// @dev auditId => AuditRecord
    mapping(bytes32 => AuditRecord) private _records;

    /// @dev Total catatan audit yang dibuat
    uint256 private _totalRecords;

    /// @dev Alamat yang diotorisasi untuk memanggil createRecord/revokeRecord
    mapping(address => bool) private _authorizedCallers;

    /// @dev Admin modul
    address private immutable _admin;

    /// @dev Pause flag
    bool private _paused;

    /// @dev Batas batch revocation
    uint256 public constant MAX_BATCH_REVOKE = 200;

    // ═══════════════════════════════════════════════════════════════
    //                       MODIFIERS
    // ═══════════════════════════════════════════════════════════════

    modifier onlyAuthorized() {
        if (!_authorizedCallers[msg.sender] && msg.sender != _admin) {
            revert ARL_Unauthorized();
        }
        _;
    }

    modifier onlyAdmin() {
        if (msg.sender != _admin) revert ARL_Unauthorized();
        _;
    }

    modifier whenNotPaused() {
        if (_paused) revert ARL_Paused();
        _;
    }

    // ═══════════════════════════════════════════════════════════════
    //                     CONSTRUCTOR
    // ═══════════════════════════════════════════════════════════════

    /// @param admin_ Alamat admin yang mengelola modul
    constructor(address admin_) {
        if (admin_ == address(0)) revert ARL_Unauthorized();
        _admin = admin_;
    }

    // ═══════════════════════════════════════════════════════════════
    //                     ADMIN FUNCTIONS
    // ═══════════════════════════════════════════════════════════════

    /// @notice Otorisasi alamat kontrak untuk interaksi
    function setAuthorizedCaller(address caller, bool authorized) external onlyAdmin {
        _authorizedCallers[caller] = authorized;
    }

    /// @notice Toggle pause state
    function togglePause() external onlyAdmin {
        _paused = !_paused;
    }

    // ═══════════════════════════════════════════════════════════════
    //                    RECORD OPERATIONS
    // ═══════════════════════════════════════════════════════════════

    /// @inheritdoc IAuditRecordLedger
    function createRecord(
        bytes32 auditId,
        bytes32 userHash,
        bytes32 dataHash,
        address recordedBy
    ) external override onlyAuthorized whenNotPaused {
        if (auditId == bytes32(0)) revert ARL_ZeroAuditId();
        if (userHash == bytes32(0)) revert ARL_ZeroHash();

        // Cek tidak ada duplikat
        if (_records[auditId].status != AuditStatus.NON_EXISTENT) {
            revert ARL_RecordAlreadyExists(auditId);
        }

        _records[auditId] = AuditRecord({
            status: AuditStatus.ACTIVE_VALID,
            recordedAt: uint64(block.timestamp),
            revokedAt: 0,
            userHash: userHash,
            dataHash: dataHash,
            recordedBy: recordedBy,
            revocationReason: ""
        });

        unchecked { _totalRecords++; }

        emit AuditRecordCreated(auditId, userHash, dataHash, recordedBy, uint64(block.timestamp));
    }

    /// @inheritdoc IAuditRecordLedger
    function revokeRecord(bytes32 auditId, string calldata reason) external override onlyAuthorized whenNotPaused {
        _revokeInternal(auditId, reason);
    }

    /// @inheritdoc IAuditRecordLedger
    function batchRevokeRecords(
        bytes32[] calldata auditIds,
        string calldata reason
    ) external override onlyAuthorized whenNotPaused {
        uint256 len = auditIds.length;
        if (len == 0) revert ARL_EmptyBatch();
        if (len > MAX_BATCH_REVOKE) revert ARL_BatchTooLarge(len, MAX_BATCH_REVOKE);
        if (bytes(reason).length == 0) revert ARL_InvalidReason();

        for (uint256 i; i < len;) {
            _revokeInternal(auditIds[i], reason);
            unchecked { ++i; }
        }

        emit AuditRecordBatchRevoked(auditIds, msg.sender, reason, uint64(block.timestamp));
    }

    // ═══════════════════════════════════════════════════════════════
    //                       VIEW FUNCTIONS
    // ═══════════════════════════════════════════════════════════════

    /// @inheritdoc IAuditRecordLedger
    function getRecord(bytes32 auditId) external view override returns (AuditRecord memory) {
        return _records[auditId];
    }

    /// @inheritdoc IAuditRecordLedger
    function getStatus(bytes32 auditId) external view override returns (AuditStatus) {
        return _records[auditId].status;
    }

    /// @inheritdoc IAuditRecordLedger
    function recordExists(bytes32 auditId) external view override returns (bool) {
        return _records[auditId].status != AuditStatus.NON_EXISTENT;
    }

    /// @inheritdoc IAuditRecordLedger
    function totalRecords() external view override returns (uint256) {
        return _totalRecords;
    }

    /// @notice Cek apakah modul paused
    function isPaused() external view returns (bool) {
        return _paused;
    }

    /// @notice Cek otorisasi
    function isAuthorizedCaller(address caller) external view returns (bool) {
        return _authorizedCallers[caller];
    }

    // ═══════════════════════════════════════════════════════════════
    //                    INTERNAL FUNCTIONS
    // ═══════════════════════════════════════════════════════════════

    /// @dev Internal revoke logic — DRY untuk single dan batch
    function _revokeInternal(bytes32 auditId, string calldata reason) internal {
        if (auditId == bytes32(0)) revert ARL_ZeroAuditId();

        AuditRecord storage record = _records[auditId];

        if (record.status == AuditStatus.NON_EXISTENT) {
            revert ARL_RecordNotFound(auditId);
        }
        if (record.status == AuditStatus.REVOKED) {
            revert ARL_AlreadyRevoked(auditId);
        }

        record.status = AuditStatus.REVOKED;
        record.revokedAt = uint64(block.timestamp);
        record.revocationReason = reason;

        emit AuditRecordRevoked(auditId, record.userHash, msg.sender, reason, uint64(block.timestamp));
    }
}
