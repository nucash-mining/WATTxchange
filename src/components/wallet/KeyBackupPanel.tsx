import React, { useState } from 'react';
import { ethers } from 'ethers';
import { KeyRound, Eye, EyeOff, Download, Upload, Copy, ShieldAlert } from 'lucide-react';
import { mm2Service } from '../../services/mm2Service';
import { walletService } from '../../services/walletService';

/**
 * Back up the seed and per-coin private keys of the in-browser swap wallet.
 *
 * Everything happens in this page: keys come from the local kdf engine, the
 * backup file is encrypted here (PBKDF2-SHA256 → AES-256-GCM) before it is
 * offered as a download, and nothing is sent to any server.
 */

const ITER = 600_000;
const enc = new TextEncoder();
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function deriveKey(password: string, salt: BufferSource, iterations: number) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

type Payload = { seed: string; seedKind: string; keys: Record<string, { address?: string; privKey: string }>; created: string };
type BackupFile = { format: 'wattxchange-key-backup'; v: 1; kdf: { name: 'PBKDF2-SHA256'; iterations: number; salt: string }; cipher: { name: 'AES-256-GCM'; iv: string }; data: string };

async function encryptPayload(p: Payload, password: string): Promise<BackupFile> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, ITER);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(p)));
  return { format: 'wattxchange-key-backup', v: 1, kdf: { name: 'PBKDF2-SHA256', iterations: ITER, salt: b64(salt) }, cipher: { name: 'AES-256-GCM', iv: b64(iv) }, data: b64(ct) };
}

async function decryptPayload(f: BackupFile, password: string): Promise<Payload> {
  if (f.format !== 'wattxchange-key-backup') throw new Error('Not a WATTxchange key backup file');
  const key = await deriveKey(password, unb64(f.kdf.salt), f.kdf.iterations);
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.cipher.iv) }, key, unb64(f.data));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch {
    throw new Error('Wrong password, or the file is damaged');
  }
}

type Entry = { id: string; coin: string; address: string; privKey: string };

/** The main wallet's addresses. ETH, ALT and WATT share one, so each address is listed once. */
function walletEntries(): Entry[] {
  const byAddress = new Map<string, Entry>();
  for (const chain of walletService.getSupportedChains()) for (const a of walletService.getAllAddresses(chain)) {
    const e = byAddress.get(a.address);
    if (!e) byAddress.set(a.address, { id: `wallet:${a.address}`, coin: chain, address: a.address, privKey: a.privateKey });
    else if (!e.coin.split(', ').includes(chain)) e.coin += `, ${chain}`;
  }
  return [...byAddress.values()];
}

const KeyBackupPanel: React.FC = () => {
  const [seed, setSeed] = useState<{ seed: string; kind: string } | null>(null);
  const [wallet, setWallet] = useState<Entry[] | null>(null);
  const [swap, setSwap] = useState<Entry[]>([]);
  const [loadingSwap, setLoadingSwap] = useState(false);
  const [shown, setShown] = useState<Set<string>>(new Set());
  const [showSeed, setShowSeed] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState('');
  const [restored, setRestored] = useState<Payload | null>(null);
  const [restorePw, setRestorePw] = useState('');
  const [restoreFile, setRestoreFile] = useState<BackupFile | null>(null);

  const load = async () => {
    setMsg('');
    const own = walletEntries();
    const phrase = walletService.getMnemonic();
    if (!own.length && !phrase) { setMsg('Sign in to your wallet first.'); return; }
    setWallet(own);
    setSeed(phrase ? { seed: phrase, kind: 'login' } : null);
    if (!phrase) return;
    setLoadingSwap(true);
    try {
      const active = mm2Service.getActiveSeed();
      if (active && active.seed !== phrase) throw new Error('it is still on the wallet you used before. Reload the page and sign in again');
      setSwap((await mm2Service.swapWalletKeys()).map((k) => ({ id: `swap:${k.coin}`, ...k })));
    } catch (e) {
      setMsg(`Could not read the swap wallet: ${(e as Error).message}`);
    } finally { setLoadingSwap(false); }
  };

  const toggle = (id: string) => setShown((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const download = async () => {
    if (!wallet) return;
    if (loadingSwap) { setMsg('Wait for the swap wallet addresses to load, so the backup includes them.'); return; }
    if (seed && !swap.length) { setMsg('The swap wallet addresses did not load, so the backup would be missing them. Press Reload and try again.'); return; }
    if (pw.length < 10) { setMsg('Use a password of at least 10 characters.'); return; }
    if (pw !== pw2) { setMsg('The passwords do not match.'); return; }
    setMsg('Encrypting…');
    const all: Payload['keys'] = {};
    for (const e of wallet) if (e.privKey) all[`Wallet ${e.coin} ${e.address}`] = { address: e.address, privKey: e.privKey };
    for (const e of swap) all[`Swap wallet ${e.coin}`] = { address: e.address, privKey: e.privKey };
    if (!seed && !Object.keys(all).length) { setMsg('There are no keys here to back up. Export them from your browser wallet.'); return; }
    const file = await encryptPayload({ seed: seed?.seed ?? '', seedKind: seed?.kind ?? 'none', keys: all, created: new Date().toISOString() }, pw);
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `wattxchange-key-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setPw(''); setPw2('');
    setMsg(`Backup downloaded with ${seed ? 'the seed and ' : ''}${Object.keys(all).length} private keys. Keep the file and its password in separate places.`);
  };

  const pickFile = async (f: File | undefined) => {
    if (!f) return;
    try { setRestoreFile(JSON.parse(await f.text())); setMsg(''); } catch { setMsg('That file is not valid JSON.'); }
  };

  const restore = async () => {
    if (!restoreFile) return;
    try { setRestored(await decryptPayload(restoreFile, restorePw)); setRestorePw(''); setMsg(''); }
    catch (e) { setMsg((e as Error).message); }
  };

  const useRestoredSeed = async () => {
    if (!restored) return;
    if (!ethers.Mnemonic.isValidMnemonic(restored.seed)) {
      setMsg('This backup has no 12 or 24-word phrase. Import its private keys into a wallet instead.');
      return;
    }
    await walletService.initializeFromMnemonic(restored.seed);
    setMsg('Signed in with the restored seed. Reload the page so the swap wallet re-derives your addresses from it.');
  };

  const copy = (t: string) => { void navigator.clipboard?.writeText(t); setMsg('Copied. Clear your clipboard when you are done.'); };

  const list = (entries: Entry[]) => entries.map((e) => (
    <div key={e.id} className="bg-gray-800/50 rounded-lg px-3 py-2 space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <b className="min-w-[4rem]">{e.coin}</b>
        <span className="font-mono text-xs text-gray-400 break-all flex-1 min-w-0">{e.address}</span>
        {e.privKey
          ? <button onClick={() => toggle(e.id)} aria-label={`${shown.has(e.id) ? 'Hide' : 'Show'} private key for ${e.coin} ${e.address}`} className="text-yellow-300 hover:text-yellow-200 text-xs">{shown.has(e.id) ? 'Hide private key' : 'Show private key'}</button>
          : <span className="text-xs text-gray-500">Kept in your browser wallet. Export it there.</span>}
      </div>
      {shown.has(e.id) && (
        <div className="flex items-center gap-2">
          <span translate="no" className="font-mono text-xs break-all select-all">{e.privKey}</span>
          <button onClick={() => copy(e.privKey)} aria-label={`Copy private key for ${e.coin}`} className="text-gray-400 hover:text-white"><Copy className="w-4 h-4" /></button>
        </div>
      )}
    </div>
  ));

  return (
    <div className="bg-gray-900/70 border border-gray-800 rounded-xl p-4 space-y-4 text-sm">
      <h3 className="font-semibold flex items-center gap-2"><KeyRound className="w-4 h-4 text-yellow-400" /> Back up your keys</h3>
      <div className="flex gap-2 text-amber-200 bg-amber-900/20 border border-amber-800/50 rounded-lg p-3">
        <ShieldAlert className="w-5 h-5 flex-shrink-0" />
        <span>Anyone with your seed phrase or a private key can take the coins. WATTxchange never sees them: they are read inside this page, and the backup file is encrypted here before you download it.</span>
      </div>

      {!wallet ? (
        <button onClick={() => void load()} className="bg-yellow-500 hover:bg-yellow-400 text-black font-semibold px-4 py-2 rounded-lg">Show my addresses</button>
      ) : (
        <>
          {seed && <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-gray-300">
                Seed phrase
              </span>
              <div className="flex gap-3">
                <button onClick={() => setShowSeed(v => !v)} className="text-gray-400 hover:text-white flex items-center gap-1">{showSeed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}{showSeed ? 'Hide' : 'Reveal'}</button>
                {showSeed && <button onClick={() => copy(seed.seed)} className="text-gray-400 hover:text-white flex items-center gap-1"><Copy className="w-4 h-4" />Copy</button>}
              </div>
            </div>
            <div translate="no" className={`font-mono bg-black/50 border border-gray-700 rounded-lg p-3 break-words select-all ${showSeed ? '' : 'blur-sm select-none'}`}>{showSeed ? seed.seed : 'hidden hidden hidden hidden hidden hidden hidden hidden hidden hidden hidden hidden'}</div>
          </div>}

          {wallet.length > 0 && (
            <div className="space-y-1">
              <div className="text-gray-300">Your wallet addresses</div>
              {list(wallet)}
            </div>
          )}

          {seed && (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-gray-300">Your swap wallet addresses</span>
                <button onClick={() => void load()} disabled={loadingSwap} className="text-xs text-gray-400 hover:text-white">{loadingSwap ? 'Loading…' : 'Reload'}</button>
              </div>
              <p className="text-xs text-amber-200">Atomic swaps use these addresses, which are different from the ones above. Other wallets won't find these coins from your seed phrase, so save these private keys too.</p>
              {list(swap)}
            </div>
          )}

          <div className="space-y-2">
            <div className="text-gray-300">Encrypted backup file with everything above</div>
            <div className="flex flex-wrap gap-2">
              <input type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder="Backup password (10+ characters)" className="bg-gray-800 border border-gray-700 rounded px-3 py-1.5 flex-1 min-w-[200px]" />
              <input type="password" value={pw2} onChange={e => setPw2(e.target.value)} placeholder="Repeat password" className="bg-gray-800 border border-gray-700 rounded px-3 py-1.5 flex-1 min-w-[200px]" />
              <button onClick={() => void download()} className="bg-yellow-500 hover:bg-yellow-400 text-black font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1"><Download className="w-4 h-4" />Download</button>
            </div>
          </div>
        </>
      )}

      <div className="space-y-2 border-t border-gray-800 pt-3">
        <div className="text-gray-300">Restore from a backup file</div>
        <div className="flex flex-wrap gap-2 items-center">
          <label className="bg-gray-800 border border-gray-700 rounded px-3 py-1.5 cursor-pointer flex items-center gap-1"><Upload className="w-4 h-4" />{restoreFile ? 'File loaded' : 'Choose file'}
            <input type="file" accept="application/json,.json" className="hidden" onChange={e => void pickFile(e.target.files?.[0])} />
          </label>
          <input type="password" value={restorePw} onChange={e => setRestorePw(e.target.value)} placeholder="Backup password" className="bg-gray-800 border border-gray-700 rounded px-3 py-1.5 flex-1 min-w-[200px]" />
          <button disabled={!restoreFile} onClick={() => void restore()} className="bg-gray-700 hover:bg-gray-600 disabled:opacity-40 px-3 py-1.5 rounded-lg">Decrypt</button>
        </div>
        {restored && (
          <div className="bg-black/40 border border-gray-700 rounded-lg p-3 space-y-2">
            <div className="text-gray-400 text-xs">Backup from {new Date(restored.created).toLocaleString()} · {Object.keys(restored.keys).length} private keys</div>
            {restored.seed && <div translate="no" className="font-mono break-words select-all">{restored.seed}</div>}
            {Object.entries(restored.keys).map(([t, k]) => <div key={t} translate="no" className="font-mono text-xs break-all"><b>{t}</b> {k.address} · {k.privKey}</div>)}
            {restored.seed && <button onClick={() => void useRestoredSeed()} className="bg-yellow-500 hover:bg-yellow-400 text-black font-semibold px-3 py-1.5 rounded-lg">Sign in with this seed</button>}
          </div>
        )}
      </div>
      {msg && <div className="text-gray-200">{msg}</div>}
    </div>
  );
};

export default KeyBackupPanel;
export { encryptPayload, decryptPayload };
