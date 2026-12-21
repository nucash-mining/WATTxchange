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

const KeyBackupPanel: React.FC = () => {
  const [seed, setSeed] = useState<{ seed: string; kind: string } | null>(null);
  const [showSeed, setShowSeed] = useState(false);
  const [keys, setKeys] = useState<Record<string, { address?: string; privKey: string }>>({});
  const [coins, setCoins] = useState<{ ticker: string; address: string }[]>([]);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState('');
  const [restored, setRestored] = useState<Payload | null>(null);
  const [restorePw, setRestorePw] = useState('');
  const [restoreFile, setRestoreFile] = useState<BackupFile | null>(null);

  const load = async () => {
    setMsg('');
    const s = mm2Service.getActiveSeed() ?? (walletService.getMnemonic() ? { seed: walletService.getMnemonic() as string, kind: 'login' } : null);
    if (!s) { setMsg('The swap wallet has not started yet. Open the Atomic Swap tab (or sign in) first.'); return; }
    setSeed(s);
    const en = await mm2Service.getEnabledCoins().catch(() => null);
    setCoins(en?.result ?? []);
  };

  const revealKey = async (ticker: string, address: string) => {
    try {
      const k = await mm2Service.exportPrivKey(ticker);
      setKeys(prev => ({ ...prev, [ticker]: { address, privKey: k } }));
    } catch (e) {
      setMsg(`${ticker}: ${(e as Error).message}`);
    }
  };

  const download = async () => {
    if (!seed) return;
    if (pw.length < 10) { setMsg('Use a password of at least 10 characters.'); return; }
    if (pw !== pw2) { setMsg('The passwords do not match.'); return; }
    setMsg('Encrypting…');
    const all = { ...keys };
    for (const c of coins) {
      if (all[c.ticker]) continue;
      try { all[c.ticker] = { address: c.address, privKey: await mm2Service.exportPrivKey(c.ticker) }; } catch { /* coin without exportable key */ }
    }
    const file = await encryptPayload({ seed: seed.seed, seedKind: seed.kind, keys: all, created: new Date().toISOString() }, pw);
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `wattxchange-key-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setPw(''); setPw2('');
    setMsg(`Backup downloaded with the seed and ${Object.keys(all).length} coin key(s). Keep the file and its password in separate places.`);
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
      setMsg('This backup holds a session seed, not a 12/24-word phrase. Import its per-coin keys into a wallet instead.');
      return;
    }
    await walletService.initializeFromMnemonic(restored.seed);
    setMsg('Signed in with the restored seed. Reload the page so the swap wallet re-derives your addresses from it.');
  };

  const copy = (t: string) => { void navigator.clipboard?.writeText(t); setMsg('Copied. Clear your clipboard when you are done.'); };

  return (
    <div className="bg-gray-900/70 border border-gray-800 rounded-xl p-4 space-y-4 text-sm">
      <h3 className="font-semibold flex items-center gap-2"><KeyRound className="w-4 h-4 text-yellow-400" /> Back up your keys</h3>
      <div className="flex gap-2 text-amber-200 bg-amber-900/20 border border-amber-800/50 rounded-lg p-3">
        <ShieldAlert className="w-5 h-5 flex-shrink-0" />
        <span>Anyone with your seed phrase or a private key can take the coins. WATTxchange never sees them: they are read from the swap engine running in this page, and the backup file is encrypted here before you download it.</span>
      </div>

      {!seed ? (
        <button onClick={() => void load()} className="bg-yellow-500 hover:bg-yellow-400 text-black font-semibold px-4 py-2 rounded-lg">Load my keys</button>
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-gray-300">
                Seed phrase {seed.kind === 'session' && <span className="text-red-300">(session seed: you are not signed in, so this page made a temporary one. Save it now or any coins sent to its addresses are lost when you reload.)</span>}
              </span>
              <div className="flex gap-3">
                <button onClick={() => setShowSeed(v => !v)} className="text-gray-400 hover:text-white flex items-center gap-1">{showSeed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}{showSeed ? 'Hide' : 'Reveal'}</button>
                {showSeed && <button onClick={() => copy(seed.seed)} className="text-gray-400 hover:text-white flex items-center gap-1"><Copy className="w-4 h-4" />Copy</button>}
              </div>
            </div>
            <div className={`font-mono bg-black/50 border border-gray-700 rounded-lg p-3 break-words select-all ${showSeed ? '' : 'blur-sm select-none'}`}>{showSeed ? seed.seed : 'hidden hidden hidden hidden hidden hidden hidden hidden hidden hidden hidden hidden'}</div>
          </div>

          <div className="space-y-1">
            <div className="text-gray-300">Private key for each coin</div>
            {!coins.length && <div className="text-gray-500">No coins enabled in the swap wallet yet.</div>}
            {coins.map(c => (
              <div key={c.ticker} className="flex flex-wrap items-center gap-2 bg-gray-800/50 rounded-lg px-3 py-2">
                <b className="w-16">{c.ticker}</b>
                <span className="font-mono text-xs text-gray-400 truncate flex-1 min-w-0">{c.address}</span>
                {keys[c.ticker] ? (
                  <>
                    <span className="font-mono text-xs break-all select-all">{keys[c.ticker].privKey}</span>
                    <button onClick={() => copy(keys[c.ticker].privKey)} className="text-gray-400 hover:text-white"><Copy className="w-4 h-4" /></button>
                  </>
                ) : (
                  <button onClick={() => void revealKey(c.ticker, c.address)} className="text-yellow-300 hover:text-yellow-200 text-xs">Show key</button>
                )}
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="text-gray-300">Encrypted backup file (seed + every coin key)</div>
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
            <div className="text-gray-400 text-xs">Backup from {new Date(restored.created).toLocaleString()} · {Object.keys(restored.keys).length} coin key(s)</div>
            <div className="font-mono break-words select-all">{restored.seed}</div>
            {Object.entries(restored.keys).map(([t, k]) => <div key={t} className="font-mono text-xs break-all"><b>{t}</b> {k.address} · {k.privKey}</div>)}
            <button onClick={() => void useRestoredSeed()} className="bg-yellow-500 hover:bg-yellow-400 text-black font-semibold px-3 py-1.5 rounded-lg">Sign in with this seed</button>
          </div>
        )}
      </div>
      {msg && <div className="text-gray-200">{msg}</div>}
    </div>
  );
};

export default KeyBackupPanel;
export { encryptPayload, decryptPayload };
