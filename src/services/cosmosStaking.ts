// Delegation for the Cosmos chains through any extension with the Keplr API.
import type { EncodeObject, OfflineSigner, AccountData } from '@cosmjs/proto-signing';
import { KEPLR_CHAIN_INFO, NUCHAIN } from '../config/nuchainBridges';

interface KeplrLike {
  enable(chainId: string): Promise<void>;
  experimentalSuggestChain?(info: unknown): Promise<void>;
  getOfflineSigner(chainId: string): OfflineSigner;
}

export interface CosmosChain {
  chainId: string; rest: string; rpc: string; denom: string; symbol: string; decimals: number;
  gasPrice: string; info: unknown; evmKeys?: boolean;
}

const bze = { coinDenom: 'BZE', coinMinimalDenom: 'ubze', coinDecimals: 6 };
export const COSMOS_CHAINS: Record<'BZE' | 'NU', CosmosChain> = {
  BZE: {
    chainId: 'beezee-1', rest: 'https://rest.getbze.com', rpc: 'https://rpc.getbze.com', denom: 'ubze', symbol: 'BZE', decimals: 6, gasPrice: '0.05ubze',
    info: {
      chainId: 'beezee-1', chainName: 'BeeZee', rpc: 'https://rpc.getbze.com', rest: 'https://rest.getbze.com', bip44: { coinType: 118 },
      bech32Config: {
        bech32PrefixAccAddr: 'bze', bech32PrefixAccPub: 'bzepub', bech32PrefixValAddr: 'bzevaloper',
        bech32PrefixValPub: 'bzevaloperpub', bech32PrefixConsAddr: 'bzevalcons', bech32PrefixConsPub: 'bzevalconspub',
      },
      currencies: [bze], stakeCurrency: bze, feeCurrencies: [{ ...bze, gasPriceStep: { low: 0.01, average: 0.05, high: 0.1 } }],
    },
  },
  NU: {
    chainId: NUCHAIN.cosmosChainId, rest: NUCHAIN.rest, rpc: NUCHAIN.rpc, denom: NUCHAIN.nativeDenom, symbol: NUCHAIN.nativeSymbol,
    decimals: 18, gasPrice: `1500000000${NUCHAIN.nativeDenom}`, info: KEPLR_CHAIN_INFO, evmKeys: true,
  },
};

const w = () => window as unknown as { keplr?: KeplrLike; leap?: KeplrLike; vidulum?: KeplrLike; cosmostation?: { providers?: { keplr?: KeplrLike } } };
export const COSMOS_WALLETS: { id: string; name: string; url: string; get: () => KeplrLike | undefined }[] = [
  { id: 'keplr', name: 'Keplr', url: 'https://www.keplr.app/get', get: () => w().keplr },
  { id: 'leap', name: 'Leap', url: 'https://www.leapwallet.io/download', get: () => w().leap },
  { id: 'cosmostation', name: 'Cosmostation', url: 'https://www.cosmostation.io/products/cosmostation_extension', get: () => w().cosmostation?.providers?.keplr },
  { id: 'vidulum', name: 'Vidulum', url: 'https://vidulum.app', get: () => w().vidulum },
];

export interface Session { address: string; signer: OfflineSigner; wallet: string }

export async function connectCosmos(chain: CosmosChain, walletId: string): Promise<Session> {
  const entry = COSMOS_WALLETS.find((x) => x.id === walletId);
  const provider = entry?.get();
  if (!entry || !provider) throw new Error('Wallet extension not found');
  try {
    await provider.enable(chain.chainId);
  } catch (e) {
    // Either the user said no, or the wallet doesn't know the chain yet.
    if (/reject|denied|cancel/i.test((e as Error)?.message ?? '') || !provider.experimentalSuggestChain) throw e;
    await provider.experimentalSuggestChain(chain.info);
    await provider.enable(chain.chainId);
  }
  const signer = provider.getOfflineSigner(chain.chainId);
  const [account] = await signer.getAccounts();
  if (!account) throw new Error('The wallet returned no account for this chain');
  return { address: account.address, signer, wallet: entry.name };
}

/** "1.5" -> "1500000" without going through floating point. Null when it isn't a positive amount. */
export function toBase(amount: string, decimals: number): string | null {
  const m = amount.trim().match(/^(\d*)(?:\.(\d*))?$/);
  if (!m || (!m[1] && !m[2]) || (m[2]?.length ?? 0) > decimals) return null;
  const n = BigInt((m[1] || '0') + (m[2] ?? '').padEnd(decimals, '0'));
  return n > 0n ? n.toString() : null;
}

export interface Position { balance: number; staked: Record<string, string>; rewards: number; rewardsFrom: string[]; unbondingDays: number }

export async function loadPosition(chain: CosmosChain, address: string): Promise<Position> {
  const get = async (p: string) => {
    const r = await fetch(chain.rest + p, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`${chain.symbol} node answered HTTP ${r.status}`);
    return r.json();
  };
  const [bal, del, rew, par] = await Promise.all([
    get(`/cosmos/bank/v1beta1/balances/${address}/by_denom?denom=${chain.denom}`),
    get(`/cosmos/staking/v1beta1/delegations/${address}?pagination.limit=200`),
    get(`/cosmos/distribution/v1beta1/delegators/${address}/rewards`),
    get('/cosmos/staking/v1beta1/params'),
  ]);
  const unit = 10 ** chain.decimals;
  const staked: Record<string, string> = {};
  for (const d of del.delegation_responses ?? []) staked[d.delegation.validator_address] = d.balance.amount;
  const reward = (list: { denom: string; amount: string }[] | null) => Number(list?.find((c) => c.denom === chain.denom)?.amount ?? 0) / unit;
  return {
    balance: Number(bal.balance?.amount ?? 0) / unit,
    staked,
    rewards: reward(rew.total),
    rewardsFrom: (rew.rewards ?? []).filter((r: { reward: { denom: string; amount: string }[] }) => reward(r.reward) > 0).map((r: { validator_address: string }) => r.validator_address),
    unbondingDays: Math.round(parseInt(par.params.unbonding_time) / 86400),
  };
}

export const delegateMsg = (delegator: string, validator: string, denom: string, amount: string): EncodeObject =>
  ({ typeUrl: '/cosmos.staking.v1beta1.MsgDelegate', value: { delegatorAddress: delegator, validatorAddress: validator, amount: { denom, amount } } });
export const undelegateMsg = (delegator: string, validator: string, denom: string, amount: string): EncodeObject =>
  ({ typeUrl: '/cosmos.staking.v1beta1.MsgUndelegate', value: { delegatorAddress: delegator, validatorAddress: validator, amount: { denom, amount } } });
export const claimMsg = (delegator: string, validator: string): EncodeObject =>
  ({ typeUrl: '/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward', value: { delegatorAddress: delegator, validatorAddress: validator } });

/** Signs in the extension, broadcasts, waits for the block. Returns the tx hash. */
export async function send(chain: CosmosChain, s: Session, msgs: EncodeObject[]): Promise<string> {
  const { SigningStargateClient, GasPrice, assertIsDeliverTxSuccess, calculateFee } = await import('@cosmjs/stargate');
  let signer = s.signer;
  if (chain.evmKeys) {
    // Wallets report these keys as plain secp256k1; the chain needs the EVM key type.
    const accounts = async () => (await s.signer.getAccounts()).map((a) => ({ ...a, algo: 'eth_secp256k1' }) as AccountData);
    signer = { ...s.signer, getAccounts: accounts,
      ...('signDirect' in s.signer ? { signDirect: s.signer.signDirect.bind(s.signer) } : {}),
      ...('signAmino' in s.signer ? { signAmino: s.signer.signAmino.bind(s.signer) } : {}) } as OfflineSigner;
  }
  const gasPrice = GasPrice.fromString(chain.gasPrice);
  const client = await SigningStargateClient.connectWithSigner(chain.rpc, signer, { gasPrice });
  try {
    const fee = chain.evmKeys ? calculateFee(250_000 * msgs.length, gasPrice) : 1.5;
    const r = await client.signAndBroadcast(s.address, msgs, fee);
    assertIsDeliverTxSuccess(r);
    return r.transactionHash;
  } finally { client.disconnect(); }
}
