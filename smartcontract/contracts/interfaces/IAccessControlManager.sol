// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title IAccessControlManager
/// @notice Interface untuk manajemen kontrol akses RBAC sistem EzSign
interface IAccessControlManager {
    // ═══════════════════════════════════════════════════════════════
    //                          ERRORS
    // ═══════════════════════════════════════════════════════════════
    error ACM_ZeroAddress();
    error ACM_NotAdmin();
    error ACM_NotPendingAdmin();
    error ACM_AlreadyWorker(address account);
    error ACM_NotWorker(address account);
    error ACM_AlreadyGuarantor(address account);
    error ACM_NotGuarantor(address account);
    error ACM_TimelockNotElapsed(uint256 executeAfter);
    error ACM_NoActiveProposal();
    error ACM_ProposalAlreadyActive();
    error ACM_Paused();

    // ═══════════════════════════════════════════════════════════════
    //                          EVENTS
    // ═══════════════════════════════════════════════════════════════
    event AdminTransferProposed(address indexed currentAdmin, address indexed pendingAdmin, uint256 executeAfter);
    event AdminTransferAccepted(address indexed previousAdmin, address indexed newAdmin);
    event AdminTransferCancelled(address indexed currentAdmin, address indexed cancelledPending);
    event WorkerAdded(address indexed worker, address indexed addedBy);
    event WorkerRemoved(address indexed worker, address indexed removedBy);
    event GuarantorAdded(address indexed guarantor, address indexed addedBy);
    event GuarantorRemoved(address indexed guarantor, address indexed removedBy);
    event GovernanceActionLogged(bytes32 indexed actionType, address indexed actor, bytes data);

    // ═══════════════════════════════════════════════════════════════
    //                       VIEW FUNCTIONS
    // ═══════════════════════════════════════════════════════════════
    function admin() external view returns (address);
    function pendingAdmin() external view returns (address);
    function timelockDuration() external view returns (uint256);
    function isWorker(address account) external view returns (bool);
    function isGuarantor(address account) external view returns (bool);
    function getWorkerCount() external view returns (uint256);
    function getGuarantorCount() external view returns (uint256);

    // ═══════════════════════════════════════════════════════════════
    //                     MUTATIVE FUNCTIONS
    // ═══════════════════════════════════════════════════════════════
    function proposeAdminTransfer(address newAdmin) external;
    function acceptAdminTransfer() external;
    function cancelAdminTransfer() external;
    function addWorker(address worker) external;
    function removeWorker(address worker) external;
    function addGuarantor(address guarantor) external;
    function removeGuarantor(address guarantor) external;
}
