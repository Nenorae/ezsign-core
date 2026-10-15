// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title SignatureValidator
/// @author EzSign Team
/// @notice Library internal untuk validasi ECDSA dengan sanitasi keamanan penuh
/// @dev Inline library — zero gas overhead dari CALL eksternal.
///      Menerapkan: EIP-712 typed data hashing, low-s enforcement,
///      v-value sanitization, zero-address recovery guard.
library SignatureValidator {
    // ═══════════════════════════════════════════════════════════════
    //                        CONSTANTS
    // ═══════════════════════════════════════════════════════════════

    /// @dev Batas atas kurva secp256k1 order / 2 untuk low-s enforcement
    /// Mencegah signature malleability (EIP-2)
    uint256 internal constant SECP256K1_HALF_ORDER =
        0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    /// @dev Secp256k1 order N
    uint256 internal constant SECP256K1_ORDER =
        0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;

    // ═══════════════════════════════════════════════════════════════
    //                        CUSTOM ERRORS
    // ═══════════════════════════════════════════════════════════════

    error SV_InvalidSignatureLength(uint256 length);
    error SV_InvalidV(uint8 v);
    error SV_HighS(uint256 s);
    error SV_ZeroR();
    error SV_ZeroS();
    error SV_RExceedsOrder(uint256 r);
    error SV_SExceedsOrder(uint256 s);
    error SV_RecoveredZeroAddress();
    error SV_SignatureMismatch(address expected, address recovered);

    // ═══════════════════════════════════════════════════════════════
    //                     EIP-712 DOMAIN
    // ═══════════════════════════════════════════════════════════════

    /// @dev TypeHash untuk EIP-712 domain separator
    bytes32 internal constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    /// @dev TypeHash untuk payload verifikasi
    bytes32 internal constant VERIFICATION_TYPEHASH =
        keccak256(
            "VerificationPayload(bytes32 userHash,bytes32 dataHash,uint256 nonce,uint256 expiryTimestamp,address guarantor)"
        );

    // ═══════════════════════════════════════════════════════════════
    //                    DOMAIN SEPARATOR
    // ═══════════════════════════════════════════════════════════════

    /// @notice Menghitung domain separator EIP-712
    /// @dev Direkomendasikan untuk di-cache di kontrak pemanggil,
    ///      dan di-recompute saat chainId berubah (fork protection)
    /// @param name Nama kontrak
    /// @param version Versi kontrak
    /// @param verifyingContract Alamat kontrak pemverifikasi
    /// @return Domain separator bytes32
    function computeDomainSeparator(
        string memory name,
        string memory version,
        address verifyingContract
    ) internal view returns (bytes32) {
        return keccak256(
            abi.encode(
                DOMAIN_TYPEHASH,
                keccak256(bytes(name)),
                keccak256(bytes(version)),
                block.chainid,
                verifyingContract
            )
        );
    }

    // ═══════════════════════════════════════════════════════════════
    //                    STRUCT HASHING
    // ═══════════════════════════════════════════════════════════════

    /// @notice Menghitung hash EIP-712 dari VerificationPayload
    /// @param userHash Hash pseudonim pengguna
    /// @param dataHash Hash data yang diverifikasi
    /// @param nonce Nonce anti-replay
    /// @param expiryTimestamp Batas waktu validitas
    /// @param guarantor Alamat guarantor
    /// @return Struct hash bytes32
    function hashVerificationPayload(
        bytes32 userHash,
        bytes32 dataHash,
        uint256 nonce,
        uint256 expiryTimestamp,
        address guarantor
    ) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                VERIFICATION_TYPEHASH,
                userHash,
                dataHash,
                nonce,
                expiryTimestamp,
                guarantor
            )
        );
    }

    /// @notice Menghitung digest EIP-712 lengkap (untuk ecrecover)
    /// @param domainSeparator Domain separator yang sudah dihitung
    /// @param structHash Hash dari struct yang ditandatangani
    /// @return Digest bytes32 siap untuk ecrecover
    function computeTypedDataHash(
        bytes32 domainSeparator,
        bytes32 structHash
    ) internal pure returns (bytes32) {
        return keccak256(
            abi.encodePacked("\x19\x01", domainSeparator, structHash)
        );
    }

    // ═══════════════════════════════════════════════════════════════
    //                 SIGNATURE RECOVERY & VALIDATION
    // ═══════════════════════════════════════════════════════════════

    /// @notice Memecah signature menjadi komponen v, r, s
    /// @param signature Signature bytes (harus 65 byte)
    /// @return v Recovery ID
    /// @return r Komponen r
    /// @return s Komponen s
    function splitSignature(bytes calldata signature)
        internal
        pure
        returns (uint8 v, bytes32 r, bytes32 s)
    {
        if (signature.length != 65) {
            revert SV_InvalidSignatureLength(signature.length);
        }

        assembly {
            // calldata layout: offset + 0..31 = r, 32..63 = s, 64 = v
            r := calldataload(signature.offset)
            s := calldataload(add(signature.offset, 0x20))
            v := byte(0, calldataload(add(signature.offset, 0x40)))
        }
    }

    /// @notice Sanitasi komprehensif terhadap komponen v, r, s
    /// @dev Mencegah: high-s malleability, invalid v, zero r/s, r/s ≥ order
    /// @param v Recovery ID
    /// @param r Komponen r
    /// @param s Komponen s
    function sanitizeSignatureComponents(uint8 v, bytes32 r, bytes32 s) internal pure {
        // V harus 27 atau 28
        if (v != 27 && v != 28) {
            revert SV_InvalidV(v);
        }

        uint256 rUint = uint256(r);
        uint256 sUint = uint256(s);

        // R tidak boleh nol
        if (rUint == 0) {
            revert SV_ZeroR();
        }

        // S tidak boleh nol
        if (sUint == 0) {
            revert SV_ZeroS();
        }

        // R harus < order secp256k1
        if (rUint >= SECP256K1_ORDER) {
            revert SV_RExceedsOrder(rUint);
        }

        // S harus < order secp256k1
        if (sUint >= SECP256K1_ORDER) {
            revert SV_SExceedsOrder(sUint);
        }

        // Low-s enforcement: s harus ≤ half order (EIP-2 / BIP-62)
        if (sUint > SECP256K1_HALF_ORDER) {
            revert SV_HighS(sUint);
        }
    }

    /// @notice Recover alamat penandatangan dari digest dan signature
    /// @dev Menerapkan sanitasi penuh sebelum ecrecover
    /// @param digest Hash EIP-712 yang ditandatangani
    /// @param signature Signature bytes (65 byte)
    /// @return signer Alamat yang di-recover
    function recoverSigner(bytes32 digest, bytes calldata signature)
        internal
        pure
        returns (address signer)
    {
        (uint8 v, bytes32 r, bytes32 s) = splitSignature(signature);

        // Sanitasi komprehensif
        sanitizeSignatureComponents(v, r, s);

        // Recovery
        signer = ecrecover(digest, v, r, s);

        // Guard: ecrecover mengembalikan address(0) pada input invalid
        if (signer == address(0)) {
            revert SV_RecoveredZeroAddress();
        }
    }

    /// @notice Verifikasi bahwa signature cocok dengan alamat yang diharapkan
    /// @param digest Hash yang ditandatangani
    /// @param signature Signature bytes
    /// @param expectedSigner Alamat yang diharapkan
    function verifySignature(
        bytes32 digest,
        bytes calldata signature,
        address expectedSigner
    ) internal pure {
        address recovered = recoverSigner(digest, signature);
        if (recovered != expectedSigner) {
            revert SV_SignatureMismatch(expectedSigner, recovered);
        }
    }
}
