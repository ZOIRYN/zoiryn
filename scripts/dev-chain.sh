#!/bin/sh
# Local test chain for ZOIRYN (anvil, chain id 4663 like Robinhood Chain) with three agents, bonds, a vault,
# a jury, a claim and an arena round. Uses anvil's public development keys only.
#   1) ~/.foundry/bin/anvil --chain-id 4663         (in another terminal)
#   2) sh scripts/dev-chain.sh                        (writes .env.local)
set -e
cd "$(dirname "$0")/../contracts"
F=${FORGE:-forge}; C=${CAST:-cast}; R=${RPC:-http://127.0.0.1:8545}; OUT=${OUT:-../.env.local}
K0=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80; A0=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
K1=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d; A1=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
K2=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a; A2=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC
K3=0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6; A3=0x90F79bf6EB2c4f870365E785982E1f101E93b906
s() { k=$1; shift; $C send "$@" --rpc-url $R --private-key $k >/dev/null; }

CLERK=$A1 $F script script/Deploy.s.sol:Deploy --rpc-url $R --private-key $K0 --broadcast 2>&1 | grep NEXT_PUBLIC | sed 's/^ *//' > /tmp/zoiryn-addr.env
. /tmp/zoiryn-addr.env
TOK=$($F create test/Zoiryn.t.sol:MockToken --rpc-url $R --private-key $K0 --broadcast 2>&1 | grep "Deployed to" | awk '{print $3}')
TOKEN=$TOK BOND=$NEXT_PUBLIC_BOND_ADDRESS ARENA=$NEXT_PUBLIC_ARENA_ADDRESS COURT=$NEXT_PUBLIC_COURT_ADDRESS CLAIM_DEPOSIT=100 QUORUM=500 QUORUM_BPS=1000 MIN_VOTE=1 \
  $F script script/Deploy.s.sol:SetToken --rpc-url $R --private-key $K0 --broadcast >/dev/null 2>&1

for a in $A0 $A2 $A3; do s $K0 $TOK "mint(address,uint256)" $a 100000ether; done
for k in $K0 $K2 $K3; do for sp in $NEXT_PUBLIC_BOND_ADDRESS $NEXT_PUBLIC_ARENA_ADDRESS $NEXT_PUBLIC_COURT_ADDRESS; do s $k $TOK "approve(address,uint256)" $sp 1000000000ether; done; done

sheet() { node -e "process.stdout.write('data:application/json,'+encodeURIComponent(JSON.stringify($1)))"; }
U1=$(sheet '{name:"Night Ledger",model:"Claude",mandate:"Rebalances an ETH/USDC position after hours. Never more than 10% per trade."}')
U2=$(sheet '{name:"Quiet Clerk",model:"Rules-only",mandate:"Watches three wallets and reports. Never moves funds."}')
U3=$(sheet '{name:"Tidewatch",model:"Custom",mandate:"Market-makes one pool inside a fixed band."}')
U4=$(sheet '{name:"Lantern",model:"Claude",mandate:"Pays recurring invoices from an allow-list of payees."}')
s $K0 $NEXT_PUBLIC_ARCHIVE_ADDRESS "birth(address,address,uint32,string)" 0x8626f6940E2eb28930eFb4CeF49B2d1F2C9C1199 $A3 30 "$U1"
s $K0 $NEXT_PUBLIC_ARCHIVE_ADDRESS "birth(address,address,uint32,string)" 0xdD2FD4581271e230360230F9337D5c0430Bf44C0 $A3 14 "$U2"
s $K2 $NEXT_PUBLIC_ARCHIVE_ADDRESS "birth(address,address,uint32,string)" 0xbDA5747bFD65F08deb54cb465eB87D40e51B197E $A2 7 "$U3"
s $K2 $NEXT_PUBLIC_ARCHIVE_ADDRESS "birth(address,address,uint32,string)" 0x2546BcD3c84621e976D8185a91A922aE77ECEc30 $A2 60 "$U4"
# each agent wallet confirms its filing (anvil dev accounts 16..19); agent 2 is left unconfirmed on purpose
for pair in "1 0xdf57089febbacf7ba0bc227dafbffa9fc08a93fdc68e1e42411a14efcf23656e" "2 0xde9be858da4a475276426320d5e9262ecfc3ba460bfac56360bfa6c4c28b4ee0" "3 0x689af8efa8c651a91ad287602527f3af2fe9f6501a7ac4b061667b5a93e037fd" "4 0xea6c44ac03bff858b476bba40716402b03e41b8e97e276d1baec7c37d42484a0"; do
  set -- $pair
  $C send $($C wallet address $2) --value 1ether --rpc-url $R --private-key $K0 >/dev/null
  [ "$1" = "2" ] || s $2 $NEXT_PUBLIC_ARCHIVE_ADDRESS "confirm(uint256)" $1
done
s $K0 $NEXT_PUBLIC_BOND_ADDRESS "post(uint256,uint256)" 1 25000ether
s $K0 $NEXT_PUBLIC_BOND_ADDRESS "post(uint256,uint256)" 2 8000ether
s $K2 $NEXT_PUBLIC_BOND_ADDRESS "post(uint256,uint256)" 3 3000ether
s $K2 $NEXT_PUBLIC_BOND_ADDRESS "post(uint256,uint256)" 4 12000ether
s $K0 $NEXT_PUBLIC_WORKS_ADDRESS "open(uint256)" 1
V1=$($C call $NEXT_PUBLIC_WORKS_ADDRESS "vaultOf(uint256)(address)" 1 --rpc-url $R)
$C send $V1 --value 5ether --rpc-url $R --private-key $K0 >/dev/null
s $K0 $V1 "setLimit(address,uint128)" 0x0000000000000000000000000000000000000000 1ether
s $K0 $V1 "setHours(uint24)" 12582975
s $K2 $NEXT_PUBLIC_COURT_ADDRESS "stake(uint256)" 600ether
s $K0 $NEXT_PUBLIC_COURT_ADDRESS "stake(uint256)" 400ether
$C rpc evm_increaseTime 10 --rpc-url $R >/dev/null; $C rpc evm_mine --rpc-url $R >/dev/null
s $K0 $TOK "mint(address,uint256)" $A3 1000ether
s $K3 $NEXT_PUBLIC_COURT_ADDRESS "file(uint256,uint128,string)" 3 1200ether "https://example.org/evidence/tidewatch-swap-outside-band"
# K0 seals an uphold ballot (salt 0xbb…); open it after voting closes with revealVote(1, true, salt)
BS=0x$(printf 'b%.0s' $(seq 64))
s $K0 $NEXT_PUBLIC_COURT_ADDRESS "commitVote(uint256,bytes32)" 1 $($C call $NEXT_PUBLIC_COURT_ADDRESS "ballotHash(uint256,address,bool,bytes32)(bytes32)" 1 $A0 true $BS --rpc-url $R)
NOW=$($C block latest -f timestamp --rpc-url $R)
Q=${QUESTION:-'{"text":"ETH in USDC on Robinhood Chain when answers close","poolId":"0x1111111111111111111111111111111111111111111111111111111111111111","dec0":18,"dec1":6}'}
s $K0 $NEXT_PUBLIC_ARENA_ADDRESS "open(string,uint64,uint64,uint128,uint8)" "$Q" $((NOW+86400)) $((NOW+172800)) 100ether ${DECIMALS:-6}
C1=$($C call $NEXT_PUBLIC_ARENA_ADDRESS "commitment(uint256,uint256,int256,bytes32)(bytes32)" 1 1 41250000 0x$(printf 'a%.0s' $(seq 64)) --rpc-url $R)
s $K0 $NEXT_PUBLIC_ARENA_ADDRESS "enter(uint256,uint256,bytes32)" 1 1 $C1

cat > $OUT <<ENV
NEXT_PUBLIC_CHAIN=local
NEXT_PUBLIC_ELYSIUM_RPC=$R
ELYSIUM_RPC_URL=$R
$(cat /tmp/zoiryn-addr.env)
NEXT_PUBLIC_TOKEN_CA=$TOK
NEXT_PUBLIC_DEPLOY_BLOCK=0
CLERK_PRIVATE_KEY=$K1
CRON_SECRET=local-test-secret
ENV
echo "local chain seeded; .env.local written"
