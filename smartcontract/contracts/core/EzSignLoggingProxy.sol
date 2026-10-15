// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title EzSignLoggingProxy
/// @author EzSign Team
/// @notice EIP-1967 Transparent Proxy untuk EzSignLogging
/// @dev Alamat publik ABADI — ini yang dipakai selamanya.
///      Semua state disimpan di sini. Implementation bisa diganti via upgrade.
///
/// EIP-1967 Storage Slots:
///   - Implementation: 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc
///   - Admin:          0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103
contract EzSignLoggingProxy {
    // ═══════════════════════════════════════════════════════════════
    //                    EIP-1967 SLOTS
    // ═══════════════════════════════════════════════════════════════

    /// @dev EIP-1967 implementation slot = bytes32(uint256(keccak256("eip1967.proxy.implementation")) - 1)
    bytes32 private constant _IMPLEMENTATION_SLOT =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    /// @dev EIP-1967 admin slot = bytes32(uint256(keccak256("eip1967.proxy.admin")) - 1)
    bytes32 private constant _ADMIN_SLOT =
        0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103;

    // ═══════════════════════════════════════════════════════════════
    //                        ERRORS
    // ═══════════════════════════════════════════════════════════════

    error Proxy_NotAdmin();
    error Proxy_ZeroAddress();
    error Proxy_DelegateCallFailed();
    error Proxy_AdminCannotFallback();

    // ═══════════════════════════════════════════════════════════════
    //                        EVENTS
    // ═══════════════════════════════════════════════════════════════

    event Upgraded(address indexed implementation);
    event AdminChanged(address indexed previousAdmin, address indexed newAdmin);

    // ═══════════════════════════════════════════════════════════════
    //                     CONSTRUCTOR
    // ═══════════════════════════════════════════════════════════════

    /// @param initialImplementation Alamat implementasi awal (EzSignLoggingLogicV1)
    /// @param initialAdmin Alamat admin proxy (bisa multi-sig)
    /// @param initData Data untuk memanggil initialize() pada implementasi
    constructor(
        address initialImplementation,
        address initialAdmin,
        bytes memory initData
    ) {
        if (initialImplementation == address(0)) revert Proxy_ZeroAddress();
        if (initialAdmin == address(0)) revert Proxy_ZeroAddress();

        _setImplementation(initialImplementation);
        _setAdmin(initialAdmin);

        // Call initialize pada implementasi jika ada initData
        if (initData.length > 0) {
            (bool success,) = initialImplementation.delegatecall(initData);
            if (!success) revert Proxy_DelegateCallFailed();
        }

        emit Upgraded(initialImplementation);
        emit AdminChanged(address(0), initialAdmin);
    }

    // ═══════════════════════════════════════════════════════════════
    //                    ADMIN FUNCTIONS
    // ═══════════════════════════════════════════════════════════════

    /// @notice Upgrade implementasi ke alamat baru
    /// @param newImplementation Alamat implementasi baru
    /// @param data Data opsional untuk migration call
    function upgradeTo(address newImplementation, bytes calldata data) external {
        if (msg.sender != _getAdmin()) revert Proxy_NotAdmin();
        if (newImplementation == address(0)) revert Proxy_ZeroAddress();

        _setImplementation(newImplementation);
        emit Upgraded(newImplementation);

        if (data.length > 0) {
            (bool success,) = newImplementation.delegatecall(data);
            if (!success) revert Proxy_DelegateCallFailed();
        }
    }

    /// @notice Transfer admin proxy ke alamat baru
    /// @param newAdmin Alamat admin baru
    function changeAdmin(address newAdmin) external {
        if (msg.sender != _getAdmin()) revert Proxy_NotAdmin();
        if (newAdmin == address(0)) revert Proxy_ZeroAddress();

        address previousAdmin = _getAdmin();
        _setAdmin(newAdmin);
        emit AdminChanged(previousAdmin, newAdmin);
    }

    /// @notice Mendapatkan alamat implementasi saat ini
    function implementation() external view returns (address) {
        if (msg.sender != _getAdmin()) revert Proxy_NotAdmin();
        return _getImplementation();
    }

    /// @notice Mendapatkan alamat admin saat ini
    function proxyAdmin() external view returns (address) {
        if (msg.sender != _getAdmin()) revert Proxy_NotAdmin();
        return _getAdmin();
    }

    // ═══════════════════════════════════════════════════════════════
    //                      FALLBACK
    // ═══════════════════════════════════════════════════════════════

    /// @dev Semua panggilan yang bukan admin function → delegatecall ke implementation
    /// Admin TIDAK boleh memanggil fallback (Transparent Proxy pattern)
    fallback() external payable {
        // Transparent Proxy: admin hanya bisa akses admin functions
        if (msg.sender == _getAdmin()) revert Proxy_AdminCannotFallback();
        _delegate(_getImplementation());
    }

    receive() external payable {
        if (msg.sender == _getAdmin()) revert Proxy_AdminCannotFallback();
        _delegate(_getImplementation());
    }

    // ═══════════════════════════════════════════════════════════════
    //                  INTERNAL FUNCTIONS
    // ═══════════════════════════════════════════════════════════════

    /// @dev Delegatecall ke implementasi
    function _delegate(address impl) internal {
        assembly {
            // Copy calldata ke memory
            calldatacopy(0, 0, calldatasize())

            // Delegatecall ke implementasi
            let result := delegatecall(gas(), impl, 0, calldatasize(), 0, 0)

            // Copy return data ke memory
            returndatacopy(0, 0, returndatasize())

            switch result
            case 0 {
                // Revert dengan return data dari implementasi
                revert(0, returndatasize())
            }
            default {
                // Return dengan return data dari implementasi
                return(0, returndatasize())
            }
        }
    }

    /// @dev Set implementasi di slot EIP-1967
    function _setImplementation(address newImplementation) internal {
        assembly {
            sstore(_IMPLEMENTATION_SLOT, newImplementation)
        }
    }

    /// @dev Get implementasi dari slot EIP-1967
    function _getImplementation() internal view returns (address impl) {
        assembly {
            impl := sload(_IMPLEMENTATION_SLOT)
        }
    }

    /// @dev Set admin di slot EIP-1967
    function _setAdmin(address newAdmin) internal {
        assembly {
            sstore(_ADMIN_SLOT, newAdmin)
        }
    }

    /// @dev Get admin dari slot EIP-1967
    function _getAdmin() internal view returns (address adm) {
        assembly {
            adm := sload(_ADMIN_SLOT)
        }
    }
}
