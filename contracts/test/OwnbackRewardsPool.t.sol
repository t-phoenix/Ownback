// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {OwnbackRewardsPool} from "../src/OwnbackRewardsPool.sol";
import {MockUSDC} from "./mocks/Mocks.sol";

contract OwnbackRewardsPoolTest is Test {
    MockUSDC usdc;
    OwnbackRewardsPool pool;
    address owner = makeAddr("owner");
    address payer = makeAddr("payer");
    address user = makeAddr("user");

    function setUp() public {
        vm.warp(1_800_000_000);
        usdc = new MockUSDC();
        pool = new OwnbackRewardsPool(IERC20(address(usdc)), owner, payer, 25e6, 100e6);
        usdc.mint(address(pool), 500e6);
    }

    function test_pay_once_only() public {
        vm.expectEmit(address(pool));
        emit OwnbackRewardsPool.Paid("a", user, 1e6);
        vm.prank(payer);
        pool.pay("a", user, 1e6);
        assertEq(usdc.balanceOf(user), 1e6);
        assertTrue(pool.paid("a"));
        assertEq(pool.totalPaid(), 1e6);

        vm.prank(payer);
        vm.expectRevert(OwnbackRewardsPool.AlreadyPaid.selector);
        pool.pay("a", user, 1e6);
        assertEq(usdc.balanceOf(user), 1e6);
    }

    function test_only_payer_pays(address who) public {
        vm.assume(who != payer);
        vm.prank(who);
        vm.expectRevert(OwnbackRewardsPool.NotPayer.selector);
        pool.pay("a", user, 1e6);
    }

    function test_bad_input() public {
        vm.startPrank(payer);
        vm.expectRevert(OwnbackRewardsPool.ZeroAddress.selector);
        pool.pay("a", address(0), 1e6);
        vm.expectRevert(OwnbackRewardsPool.ZeroAmount.selector);
        pool.pay("a", user, 0);
        vm.expectRevert(OwnbackRewardsPool.OverPaymentLimit.selector);
        pool.pay("a", user, 25e6 + 1);
    }

    function test_daily_limit_resets_next_day() public {
        vm.startPrank(payer);
        for (uint256 i = 1; i <= 4; i++) {
            pool.pay(bytes32(i), user, 25e6);
        }
        vm.expectRevert(OwnbackRewardsPool.OverDailyLimit.selector);
        pool.pay("x", user, 1);
        (,,,, uint256 left,,) = pool.status();
        assertEq(left, 0);
        vm.warp(block.timestamp + 1 days);
        pool.pay("x", user, 1);
        (uint256 bal, uint256 total,,, uint256 left2,,) = pool.status();
        assertEq(bal, 400e6 - 1);
        assertEq(total, 100e6 + 1);
        assertEq(left2, 100e6 - 1);
    }

    function test_failed_transfer_leaves_id_unpaid() public {
        vm.prank(owner);
        pool.withdraw(usdc, owner, 500e6);
        vm.prank(payer);
        vm.expectRevert();
        pool.pay("a", user, 1e6);
        assertFalse(pool.paid("a"));
        assertEq(pool.totalPaid(), 0);
    }

    function test_payer_can_pause_but_only_owner_unpauses() public {
        vm.startPrank(payer);
        pool.pause();
        vm.expectRevert(OwnbackRewardsPool.IsPaused.selector);
        pool.pay("a", user, 1e6);
        vm.expectRevert(OwnbackRewardsPool.NotOwner.selector);
        pool.unpause();
        vm.stopPrank();
        vm.prank(owner);
        pool.unpause();
        vm.prank(payer);
        pool.pay("a", user, 1e6);
    }

    function test_payer_cannot_administer() public {
        vm.startPrank(payer);
        vm.expectRevert(OwnbackRewardsPool.NotOwner.selector);
        pool.setLimits(1e12, 1e12);
        vm.expectRevert(OwnbackRewardsPool.NotOwner.selector);
        pool.setPayer(user);
        vm.expectRevert(OwnbackRewardsPool.NotOwner.selector);
        pool.withdraw(usdc, payer, 1);
        vm.stopPrank();
        vm.prank(user);
        vm.expectRevert(OwnbackRewardsPool.NotOwner.selector);
        pool.pause();
    }

    function test_owner_takes_out_any_token() public {
        MockUSDC other = new MockUSDC();
        other.mint(address(pool), 7e6);
        vm.expectEmit(address(pool));
        emit OwnbackRewardsPool.Withdrawn(address(other), user, 7e6);
        vm.startPrank(owner);
        pool.withdraw(other, user, 7e6);
        pool.withdraw(usdc, owner, 100e6);
        vm.stopPrank();
        assertEq(other.balanceOf(user), 7e6);
        assertEq(usdc.balanceOf(owner), 100e6);
        assertEq(usdc.balanceOf(address(pool)), 400e6);
    }

    function test_replaced_payer_stops_working() public {
        vm.prank(owner);
        pool.setPayer(user);
        vm.prank(payer);
        vm.expectRevert(OwnbackRewardsPool.NotPayer.selector);
        pool.pay("a", user, 1e6);
    }

    function test_rejects_zero_addresses() public {
        vm.expectRevert(OwnbackRewardsPool.ZeroAddress.selector);
        new OwnbackRewardsPool(IERC20(address(usdc)), address(0), payer, 1, 1);
        vm.startPrank(owner);
        vm.expectRevert(OwnbackRewardsPool.ZeroAddress.selector);
        pool.setPayer(address(0));
        vm.expectRevert(OwnbackRewardsPool.ZeroAddress.selector);
        pool.withdraw(usdc, address(0), 1);
    }

    function testFuzz_never_over_limits(uint96[8] calldata amounts) public {
        vm.startPrank(payer);
        for (uint256 i; i < 8; i++) {
            try pool.pay(bytes32(i), user, amounts[i] % 40e6) {} catch {}
        }
        assertLe(usdc.balanceOf(user), 100e6);
        assertEq(usdc.balanceOf(user), pool.totalPaid());
    }
}
