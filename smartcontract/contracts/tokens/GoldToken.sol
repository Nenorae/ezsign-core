// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title GoldToken (IDRT — Indonesian Rupiah Token)
/// @notice Kontrak ERC-20 standar untuk pembayaran Bali Tourist Levy & QRIS Konsorsium di Hyperledger Besu
contract GoldToken {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    address public owner;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error GT_NotOwner();
    error GT_ZeroAddress();
    error GT_InsufficientBalance(uint256 available, uint256 required);
    error GT_InsufficientAllowance(uint256 available, uint256 required);

    modifier onlyOwner() {
        if (msg.sender != owner) revert GT_NotOwner();
        _;
    }

    constructor(
        string memory _name,
        string memory _symbol,
        uint256 _initialWholeSupply
    ) {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);

        name = _name;
        symbol = _symbol;

        if (_initialWholeSupply > 0) {
            uint256 scaled = _initialWholeSupply * (10 ** decimals);
            totalSupply = scaled;
            balanceOf[msg.sender] = scaled;
            emit Transfer(address(0), msg.sender, scaled);
        }
    }

    function transfer(address to, uint256 value) external returns (bool) {
        _transfer(msg.sender, to, value);
        return true;
    }

    function approve(address spender, uint256 value) external returns (bool) {
        if (spender == address(0)) revert GT_ZeroAddress();
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed < value) {
            revert GT_InsufficientAllowance(allowed, value);
        }
        if (allowed != type(uint256).max) {
            unchecked {
                allowance[from][msg.sender] = allowed - value;
            }
        }
        _transfer(from, to, value);
        return true;
    }

    function mint(address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert GT_ZeroAddress();
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert GT_ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    function _transfer(address from, address to, uint256 value) internal {
        if (from == address(0) || to == address(0)) revert GT_ZeroAddress();
        uint256 fromBalance = balanceOf[from];
        if (fromBalance < value) {
            revert GT_InsufficientBalance(fromBalance, value);
        }
        unchecked {
            balanceOf[from] = fromBalance - value;
            balanceOf[to] += value;
        }
        emit Transfer(from, to, value);
    }
}
