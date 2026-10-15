// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IAccessControlManager} from "../interfaces/IAccessControlManager.sol";

/// @title AccessControlManager
/// @author EzSign Team
/// @notice Modul RBAC terisolasi dengan two-step admin transfer dan timelock
/// @dev Single source of truth untuk peran worker dan guarantor.
///      Pausable per-modul. Audit trail governance via events.
contract AccessControlManager is IAccessControlManager {
    // ═══════════════════════════════════════════════════════════════
    //                         STATE
    // ═══════════════════════════════════════════════════════════════

    address private _admin;
    address private _pendingAdmin;
    uint256 private _pendingAdminExecuteAfter;

    uint256 private immutable _timelockDuration;

    bool private _paused;

    mapping(address => bool) private _workers;
    mapping(address => bool) private _guarantors;

    uint256 private _workerCount;
    uint256 private _guarantorCount;

    // Alamat yang diotorisasi untuk memanggil fungsi query (core logic contract)
    mapping(address => bool) private _authorizedCallers;

    // ═══════════════════════════════════════════════════════════════
    //                       MODIFIERS
    // ═══════════════════════════════════════════════════════════════

    modifier onlyAdmin() {
        if (msg.sender != _admin) revert ACM_NotAdmin();
        _;
    }

    modifier whenNotPaused() {
        if (_paused) revert ACM_Paused();
        _;
    }

    // ═══════════════════════════════════════════════════════════════
    //                     CONSTRUCTOR
    // ═══════════════════════════════════════════════════════════════

    /// @param initialAdmin Alamat admin pertama
    /// @param timelockSeconds Durasi timelock untuk transfer admin (≥ 48 jam disarankan)
    constructor(address initialAdmin, uint256 timelockSeconds) {
        if (initialAdmin == address(0)) revert ACM_ZeroAddress();
        _admin = initialAdmin;
        _timelockDuration = timelockSeconds;

        emit GovernanceActionLogged(
            keccak256("ADMIN_INITIALIZED"),
            initialAdmin,
            abi.encode(initialAdmin, timelockSeconds)
        );
    }

    // ═══════════════════════════════════════════════════════════════
    //               TWO-STEP ADMIN TRANSFER + TIMELOCK
    // ═══════════════════════════════════════════════════════════════

    /// @inheritdoc IAccessControlManager
    function proposeAdminTransfer(address newAdmin) external onlyAdmin {
        if (newAdmin == address(0)) revert ACM_ZeroAddress();
        if (_pendingAdmin != address(0)) revert ACM_ProposalAlreadyActive();

        uint256 executeAfter = block.timestamp + _timelockDuration;
        _pendingAdmin = newAdmin;
        _pendingAdminExecuteAfter = executeAfter;

        emit AdminTransferProposed(msg.sender, newAdmin, executeAfter);
        emit GovernanceActionLogged(
            keccak256("ADMIN_TRANSFER_PROPOSED"),
            msg.sender,
            abi.encode(newAdmin, executeAfter)
        );
    }

    /// @inheritdoc IAccessControlManager
    function acceptAdminTransfer() external {
        if (msg.sender != _pendingAdmin) revert ACM_NotPendingAdmin();
        if (block.timestamp < _pendingAdminExecuteAfter) {
            revert ACM_TimelockNotElapsed(_pendingAdminExecuteAfter);
        }

        address previousAdmin = _admin;
        _admin = _pendingAdmin;
        _pendingAdmin = address(0);
        _pendingAdminExecuteAfter = 0;

        emit AdminTransferAccepted(previousAdmin, _admin);
        emit GovernanceActionLogged(
            keccak256("ADMIN_TRANSFER_ACCEPTED"),
            _admin,
            abi.encode(previousAdmin, _admin)
        );
    }

    /// @inheritdoc IAccessControlManager
    function cancelAdminTransfer() external onlyAdmin {
        if (_pendingAdmin == address(0)) revert ACM_NoActiveProposal();

        address cancelled = _pendingAdmin;
        _pendingAdmin = address(0);
        _pendingAdminExecuteAfter = 0;

        emit AdminTransferCancelled(msg.sender, cancelled);
        emit GovernanceActionLogged(
            keccak256("ADMIN_TRANSFER_CANCELLED"),
            msg.sender,
            abi.encode(cancelled)
        );
    }

    // ═══════════════════════════════════════════════════════════════
    //                    WORKER MANAGEMENT
    // ═══════════════════════════════════════════════════════════════

    /// @inheritdoc IAccessControlManager
    function addWorker(address worker) external onlyAdmin whenNotPaused {
        if (worker == address(0)) revert ACM_ZeroAddress();
        if (_workers[worker]) revert ACM_AlreadyWorker(worker);

        _workers[worker] = true;
        unchecked { _workerCount++; }

        emit WorkerAdded(worker, msg.sender);
        emit GovernanceActionLogged(keccak256("WORKER_ADDED"), msg.sender, abi.encode(worker));
    }

    /// @inheritdoc IAccessControlManager
    function removeWorker(address worker) external onlyAdmin {
        if (!_workers[worker]) revert ACM_NotWorker(worker);

        _workers[worker] = false;
        unchecked { _workerCount--; }

        emit WorkerRemoved(worker, msg.sender);
        emit GovernanceActionLogged(keccak256("WORKER_REMOVED"), msg.sender, abi.encode(worker));
    }

    // ═══════════════════════════════════════════════════════════════
    //                  GUARANTOR MANAGEMENT
    // ═══════════════════════════════════════════════════════════════

    /// @inheritdoc IAccessControlManager
    function addGuarantor(address guarantor) external onlyAdmin whenNotPaused {
        if (guarantor == address(0)) revert ACM_ZeroAddress();
        if (_guarantors[guarantor]) revert ACM_AlreadyGuarantor(guarantor);

        _guarantors[guarantor] = true;
        unchecked { _guarantorCount++; }

        emit GuarantorAdded(guarantor, msg.sender);
        emit GovernanceActionLogged(keccak256("GUARANTOR_ADDED"), msg.sender, abi.encode(guarantor));
    }

    /// @inheritdoc IAccessControlManager
    function removeGuarantor(address guarantor) external onlyAdmin {
        if (!_guarantors[guarantor]) revert ACM_NotGuarantor(guarantor);

        _guarantors[guarantor] = false;
        unchecked { _guarantorCount--; }

        emit GuarantorRemoved(guarantor, msg.sender);
        emit GovernanceActionLogged(keccak256("GUARANTOR_REMOVED"), msg.sender, abi.encode(guarantor));
    }

    // ═══════════════════════════════════════════════════════════════
    //                   AUTHORIZED CALLERS
    // ═══════════════════════════════════════════════════════════════

    /// @notice Mengotorisasi alamat kontrak untuk memanggil fungsi pada modul ini
    /// @param caller Alamat kontrak yang diotorisasi
    /// @param authorized Status otorisasi
    function setAuthorizedCaller(address caller, bool authorized) external onlyAdmin {
        if (caller == address(0)) revert ACM_ZeroAddress();
        _authorizedCallers[caller] = authorized;

        emit GovernanceActionLogged(
            keccak256("AUTHORIZED_CALLER_UPDATED"),
            msg.sender,
            abi.encode(caller, authorized)
        );
    }

    /// @notice Cek apakah alamat adalah authorized caller
    function isAuthorizedCaller(address caller) external view returns (bool) {
        return _authorizedCallers[caller];
    }

    // ═══════════════════════════════════════════════════════════════
    //                      PAUSE CONTROL
    // ═══════════════════════════════════════════════════════════════

    /// @notice Toggle pause state modul ini
    function togglePause() external onlyAdmin {
        _paused = !_paused;
        emit GovernanceActionLogged(
            keccak256("PAUSE_TOGGLED"),
            msg.sender,
            abi.encode(_paused)
        );
    }

    // ═══════════════════════════════════════════════════════════════
    //                      VIEW FUNCTIONS
    // ═══════════════════════════════════════════════════════════════

    /// @inheritdoc IAccessControlManager
    function admin() external view override returns (address) {
        return _admin;
    }

    /// @inheritdoc IAccessControlManager
    function pendingAdmin() external view override returns (address) {
        return _pendingAdmin;
    }

    /// @inheritdoc IAccessControlManager
    function timelockDuration() external view override returns (uint256) {
        return _timelockDuration;
    }

    /// @inheritdoc IAccessControlManager
    function isWorker(address account) external view override returns (bool) {
        return _workers[account];
    }

    /// @inheritdoc IAccessControlManager
    function isGuarantor(address account) external view override returns (bool) {
        return _guarantors[account];
    }

    /// @inheritdoc IAccessControlManager
    function getWorkerCount() external view override returns (uint256) {
        return _workerCount;
    }

    /// @inheritdoc IAccessControlManager
    function getGuarantorCount() external view override returns (uint256) {
        return _guarantorCount;
    }

    /// @notice Cek apakah modul dalam keadaan paused
    function isPaused() external view returns (bool) {
        return _paused;
    }
}
