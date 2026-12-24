// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title OwnbackRewardsPool (Arc)
/// @notice Holds the USDC that pays rewards (docs/20). The server key can only pay, within limits, and only once per id.
/// @dev Holds no user deposits. Anyone can fund it with a plain USDC transfer.
contract OwnbackRewardsPool {
    using SafeERC20 for IERC20;

    IERC20 public immutable usdc;
    address public immutable owner;

    address public payer;
    bool public paused;
    uint256 public maxPerPayment;
    uint256 public maxPerDay;
    uint256 public totalPaid;
    mapping(bytes32 id => bool) public paid;
    /// UTC day number => USDC paid that day.
    mapping(uint256 day => uint256) public paidOnDay;

    event Paid(bytes32 indexed id, address indexed to, uint256 amount);
    event PayerSet(address payer);
    event LimitsSet(uint256 maxPerPayment, uint256 maxPerDay);
    event PausedSet(bool paused);
    event Withdrawn(address indexed token, address indexed to, uint256 amount);

    error NotOwner();
    error NotPayer();
    error IsPaused();
    error ZeroAddress();
    error ZeroAmount();
    error AlreadyPaid();
    error OverPaymentLimit();
    error OverDailyLimit();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(IERC20 usdc_, address owner_, address payer_, uint256 maxPerPayment_, uint256 maxPerDay_) {
        if (address(usdc_) == address(0) || owner_ == address(0) || payer_ == address(0)) revert ZeroAddress();
        usdc = usdc_;
        owner = owner_;
        payer = payer_;
        maxPerPayment = maxPerPayment_;
        maxPerDay = maxPerDay_;
        emit PayerSet(payer_);
        emit LimitsSet(maxPerPayment_, maxPerDay_);
    }

    /// On Arc, USDC is the gas token, so a plain send also funds the pool.
    receive() external payable {}

    /// @param id The redemption's id. Paying the same id again reverts, so a retry is always safe.
    function pay(bytes32 id, address to, uint256 amount) external {
        if (msg.sender != payer) revert NotPayer();
        if (paused) revert IsPaused();
        if (to == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (paid[id]) revert AlreadyPaid();
        if (amount > maxPerPayment) revert OverPaymentLimit();
        uint256 day = block.timestamp / 1 days;
        if (paidOnDay[day] + amount > maxPerDay) revert OverDailyLimit();

        paid[id] = true;
        paidOnDay[day] += amount;
        totalPaid += amount;
        emit Paid(id, to, amount);
        usdc.safeTransfer(to, amount);
    }

    function status()
        external
        view
        returns (
            uint256 balance,
            uint256 totalPaid_,
            uint256 maxPerPayment_,
            uint256 maxPerDay_,
            uint256 leftToday,
            bool paused_,
            address payer_
        )
    {
        uint256 used = paidOnDay[block.timestamp / 1 days];
        leftToday = used < maxPerDay ? maxPerDay - used : 0;
        return (usdc.balanceOf(address(this)), totalPaid, maxPerPayment, maxPerDay, leftToday, paused, payer);
    }

    /// The payer may stop payments at once; only the owner may start them again.
    function pause() external {
        if (msg.sender != owner && msg.sender != payer) revert NotOwner();
        paused = true;
        emit PausedSet(true);
    }

    function unpause() external onlyOwner {
        paused = false;
        emit PausedSet(false);
    }

    function setPayer(address p) external onlyOwner {
        if (p == address(0)) revert ZeroAddress();
        payer = p;
        emit PayerSet(p);
    }

    function setLimits(uint256 perPayment, uint256 perDay) external onlyOwner {
        maxPerPayment = perPayment;
        maxPerDay = perDay;
        emit LimitsSet(perPayment, perDay);
    }

    /// Takes any token, so something sent here by mistake is never stuck.
    function withdraw(IERC20 token, address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert ZeroAddress();
        emit Withdrawn(address(token), to, amount);
        token.safeTransfer(to, amount);
    }
}
