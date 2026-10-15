// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {INonceRegistry} from "../interfaces/INonceRegistry.sol";

/// @title NonceRegistry
/// @author EzSign Team
/// @notice Registri nonce anti-replay terisolasi dengan domain separation
/// @dev Single source of truth untuk status nonce.
///      Domain separation: VERIFICATION (0) vs REVOCATION (1)
///      Mencegah replay lintas operasi yang berbeda.
contract NonceRegistry is INonceRegistry {
    // ═══════════════════════════════════════════════════════════════
    //                         STATE
    // ═══════════════════════════════════════════════════════════════

    /// @dev mapping: keccak256(userHash, domain) => nonce => used
    /// Menggunakan packing key untuk efisiensi gas
    mapping(bytes32 => mapping(uint256 => bool)) private _usedNonces;

    /// @dev Alamat-alamat yang boleh memanggil consumeNonce
    mapping(address => bool) private _authorizedConsumers;

    /// @dev Admin yang mengelola modul ini
    address private immutable _admin;

    /// @dev Pause flag
    bool private _paused;

    // ═══════════════════════════════════════════════════════════════
    //                       MODIFIERS
    // ═══════════════════════════════════════════════════════════════

    modifier onlyAuthorized() {
        if (!_authorizedConsumers[msg.sender] && msg.sender != _admin) {
            revert NR_Unauthorized();
        }
        _;
    }

    modifier onlyAdmin() {
        if (msg.sender != _admin) revert NR_Unauthorized();
        _;
    }

    modifier whenNotPaused() {
        if (_paused) revert NR_Paused();
        _;
    }

    // ═══════════════════════════════════════════════════════════════
    //                     CONSTRUCTOR
    // ═══════════════════════════════════════════════════════════════

    /// @param admin_ Alamat admin yang mengelola modul
    constructor(address admin_) {
        if (admin_ == address(0)) revert NR_Unauthorized();
        _admin = admin_;
    }

    // ═══════════════════════════════════════════════════════════════
    //                     ADMIN FUNCTIONS
    // ═══════════════════════════════════════════════════════════════

    /// @notice Otorisasi alamat kontrak untuk consume nonce
    /// @param consumer Alamat kontrak yang diotorisasi
    /// @param authorized Status otorisasi
    function setAuthorizedConsumer(address consumer, bool authorized) external onlyAdmin {
        _authorizedConsumers[consumer] = authorized;
    }

    /// @notice Toggle pause state
    function togglePause() external onlyAdmin {
        _paused = !_paused;
    }

    // ═══════════════════════════════════════════════════════════════
    //                   NONCE OPERATIONS
    // ═══════════════════════════════════════════════════════════════

    /// @inheritdoc INonceRegistry
    function consumeNonce(
        bytes32 userHash,
        uint8 domain,
        uint256 nonce
    ) external override onlyAuthorized whenNotPaused {
        if (userHash == bytes32(0)) revert NR_ZeroHash();

        bytes32 domainKey = _computeDomainKey(userHash, domain);

        if (_usedNonces[domainKey][nonce]) {
            revert NR_NonceAlreadyUsed(userHash, domain, nonce);
        }

        _usedNonces[domainKey][nonce] = true;

        emit NonceConsumed(userHash, domain, nonce);
    }

    /// @inheritdoc INonceRegistry
    function isNonceUsed(
        bytes32 userHash,
        uint8 domain,
        uint256 nonce
    ) external view override returns (bool) {
        bytes32 domainKey = _computeDomainKey(userHash, domain);
        return _usedNonces[domainKey][nonce];
    }

    /// @notice Cek apakah modul paused
    function isPaused() external view returns (bool) {
        return _paused;
    }

    /// @notice Cek apakah alamat adalah authorized consumer
    function isAuthorizedConsumer(address consumer) external view returns (bool) {
        return _authorizedConsumers[consumer];
    }

    // ═══════════════════════════════════════════════════════════════
    //                    INTERNAL HELPERS
    // ═══════════════════════════════════════════════════════════════

    /// @dev Menghitung domain key dari userHash dan domain
    /// Domain separation mencegah collision antar operasi berbeda
    function _computeDomainKey(bytes32 userHash, uint8 domain) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(userHash, domain));
    }
}
