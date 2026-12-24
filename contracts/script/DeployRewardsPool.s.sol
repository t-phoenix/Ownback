// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {OwnbackRewardsPool} from "../src/OwnbackRewardsPool.sol";

/// Arc mainnet rewards pool (docs/20). Then set REWARDS_POOL_ADDRESS on the backend and fund it in Admin → Rewards → Pool.
/// REWARDS_POOL_OWNER = your own wallet, never the server's; use the one shown on that page to manage the pool there. It can't be changed. REWARDS_PAYER = address of REWARDS_SIGNER_KEY.
/// forge script script/DeployRewardsPool.s.sol --rpc-url $RPC_ARC --broadcast --verify
contract DeployRewardsPool is Script {
    address constant ARC_USDC = 0x3600000000000000000000000000000000000000;
    uint256 constant MAX_PER_PAYMENT = 25e6; // $25, the default user limit a day
    uint256 constant MAX_PER_DAY = 100e6; // $100: the most a stolen server key could take in a day

    function run() external returns (OwnbackRewardsPool pool) {
        require(block.chainid == 5042, "not Arc mainnet");
        address owner = vm.envAddress("REWARDS_POOL_OWNER");
        address payer = vm.envAddress("REWARDS_PAYER");
        require(owner != payer, "owner and payer must differ");
        vm.startBroadcast();
        pool = new OwnbackRewardsPool(IERC20(ARC_USDC), owner, payer, MAX_PER_PAYMENT, MAX_PER_DAY);
        vm.stopBroadcast();
    }
}
