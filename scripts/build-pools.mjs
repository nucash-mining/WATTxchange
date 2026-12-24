// Writes the mining pool sites in public/pools/ (served at wattxchange.app/pools/).
// Edit the lists below and run: node scripts/build-pools.mjs
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = new URL('../public/pools/', import.meta.url)
const HOST = 'pools.wattxchange.app'
const FORM = '/miner-setup.html'

// open: the lane hands out work. paused: the port answers but sends no work. soon: no mining server yet.
// gpu: GPU science only, no mining.
const STATE = { open: 'Open', paused: 'Paused', soon: 'Not open yet', gpu: 'GPU science' }

// The merged-mining stratums. A lane is open only if a test miner gets a job from it.
const LANES = [
  { algo: 'RandomX', port: 3333, coin: 'monero', gear: 'CPU', state: 'open' },
  { algo: 'SHA-256d', port: 3334, coin: 'bitnet', gear: 'ASIC', state: 'open' },
  { algo: 'Scrypt', port: 3335, coin: 'litecoin', gear: 'ASIC', state: 'paused', test: true },
  { algo: 'Ethash', port: 3336, coin: 'altcoinchain', gear: 'GPU', state: 'open' },
  { algo: 'Equihash 144,5', port: 3337, coin: 'bitcoinz', gear: 'GPU', state: 'open' },
  { algo: 'X11', port: 3338, coin: 'dash', gear: 'ASIC', state: 'paused', test: true },
  { algo: 'kHeavyHash', port: 3339, coin: 'kaspa', gear: 'ASIC', state: 'open', test: true },
]

const xmrig = `xmrig -o ${HOST}:3333 --coin monero \\\n  -u XMR_ADDRESS+WTX_ADDRESS.rig1 -p x`
const lol = `lolMiner --algo EQUI144_5 --pers BitcoinZ \\\n  --pool ${HOST}:3337 \\\n  --user BTCZ_ADDRESS+WTX_ADDRESS.rig1 --pass x`
const eth = `lolMiner --algo ETHASH --ethstratum ETHPROXY \\\n  --pool ${HOST}:3336 \\\n  --user ALT_ADDRESS+WTX_ADDRESS.rig1 --pass x`
const asic = (port, sym) => `URL:      stratum+tcp://${HOST}:${port}\nUser:     ${sym}_ADDRESS+WTX_ADDRESS.rig1\nPassword: x`
const BLOCKED = 'Connected but no work arriving? Some routers and internet providers block mining messages. Try another connection.'

const COINS = [
  { id: 'monero', name: 'Monero', sym: 'XMR', logo: 'xmr', color: '#ff8a3d', algo: 'RandomX', gear: 'CPU',
    lead: 'Mine Monero and WATTx with the same CPU work.', cmd: xmrig, tool: 'XMRig',
    more: ['The RandomX lane also has room for your GPU: see <a href="/pools/randomx/">CPU and GPU together</a>.'] },
  { id: 'goosecoin', name: 'GooseCoin', sym: 'GOOSE', logo: 'goose', color: '#f2d36b', algo: 'Kessler@Home', gear: 'GPU', state: 'gpu', title: 'GooseCoin GPU science',
    lead: 'Your GPU does Kessler@Home science whenever nobody is using it for the LLM: not you, and not anyone else on the GH0ST_B0Y network.',
    more: ['80% of each GooseCoin block pays for Kessler@Home science.',
      'To be paid GOOSE, link your Kessler@Home account to your address in the GooseCoin wallet.',
      'GooseCoin isn’t merge-mined with WATTx. To earn WTX as well, mine with your CPU: see <a href="/pools/randomx/">the RandomX lane</a>.'] },
  { id: 'bitnet', name: 'Bitnet', sym: 'BITN', logo: 'bitn', color: '#59c3ff', algo: 'SHA-256d', gear: 'ASIC', api: 'https://bitn-exp.wattxchange.app',
    lead: 'Point a SHA-256d miner here to mine Bitnet and WATTx together.', cmd: asic(3334, 'BITN'), tool: 'Your miner’s pool settings', more: [BLOCKED] },
  { id: 'bitcoinz', name: 'BitcoinZ', sym: 'BTCZ', logo: 'btcz', color: '#f7b84b', algo: 'Equihash 144,5', gear: 'GPU',
    lead: 'Mine BitcoinZ and WATTx with one GPU.', cmd: lol, tool: 'lolMiner',
    more: ['Miners get 2,500 BTCZ of each BitcoinZ block. The network’s own funds take the rest.', BLOCKED] },
  { id: 'altcoinchain', name: 'Altcoinchain', sym: 'ALT', logo: 'alt', color: '#a78bfa', algo: 'Ethash', gear: 'GPU', site: 'https://alt-exp.wattxchange.app',
    lead: 'Mine Altcoinchain and WATTx with one GPU.', tool: 'lolMiner', cmd: eth },
  { id: 'litecoin', name: 'Litecoin', sym: 'LTC', logo: 'ltc', color: '#a9bfe0', algo: 'Scrypt', gear: 'ASIC', lead: 'Scrypt mining for WATTx, against a Litecoin test network.' },
  { id: 'dash', name: 'Dash', sym: 'DASH', logo: 'dash', color: '#4db0f5', algo: 'X11', gear: 'ASIC', lead: 'X11 mining for WATTx, against a Dash test network.' },
  { id: 'kaspa', name: 'Kaspa', sym: 'KAS', logo: 'kas', color: '#6fd6c3', algo: 'kHeavyHash', gear: 'ASIC', lead: 'kHeavyHash mining for WATTx, against a Kaspa test network.', tool: 'Your miner’s pool settings', cmd: `URL:      stratum+tcp://${HOST}:3339\nUser:     WTX_ADDRESS.rig1\nPassword: x`,
    more: ['Kaspa’s own mining protocol isn’t supported. Your miner has to speak Bitcoin stratum, and most Kaspa ASICs don’t.'] },
  { id: 'hth', name: 'HelpTheHomeless', sym: 'HTH', logo: 'hth', color: '#ff7d7d', algo: 'X25X', gear: 'CPU and GPU', state: 'soon', site: 'https://hth-exp.wattxchange.app',
    lead: 'X25X mining for HelpTheHomeless Coin.', more: ['The latest block paid its miner 12.70 HTH, checked on December 23, 2026.', 'WATTx has no X25X lane, so this pool will mine HTH alone.'] },
  { id: 'flopcoin', name: 'Flopcoin', sym: 'FLOP', logo: 'flop', color: '#7fd98a', algo: 'Scrypt', gear: 'ASIC', state: 'soon', site: 'https://flop-exp.wattxchange.app',
    lead: 'Scrypt mining for Flopcoin.', more: ['Each block pays 10,000 FLOP.', 'Flopcoin is itself merge-mined: all of the last 20 blocks we checked came from miners working on another Scrypt coin.'] },
  { id: 'ixcoin', name: 'iXcoin', sym: 'IXC', logo: 'ixc', color: '#7ab8ff', algo: 'SHA-256d', gear: 'ASIC', state: 'soon', api: 'https://ixc-api.wattxchange.app', site: 'https://ixc-exp.wattxchange.app',
    lead: 'SHA-256d mining for iXcoin.', more: ['Each block pays 1 IXC plus fees.', 'iXcoin is itself merge-mined: all of the last 20 blocks we checked came from miners working on another SHA-256d coin.'] },
]

// Nodes we run for chains that make blocks by staking. There is nothing to mine, so they get no pool.
const STAKED = [
  { name: 'THA', logo: 'tha', site: 'https://tha-exp.wattxchange.app' },
  { name: 'nuChain', logo: 'nu', site: 'https://nu-exp.wattxchange.app' },
  { name: 'Ghost', logo: 'ghost' },
  { name: 'Knolix' },
]

const lane = c => LANES.find(l => l.coin === c.id)
const state = c => c.state || lane(c).state
const coin = id => COINS.find(c => c.id === id)
const pill = s => `<span class="pill ${s}">${STATE[s]}</span>`
const logo = (f, n = 40) => f ? `<img src="/pools/logos/${f}.png" alt="" width="${n}" height="${n}">` : ''

const page = (path, { title, desc, color = '#f5c542', main }) => {
  const dir = new URL(path ? path + '/' : './', OUT)
  mkdirSync(dir, { recursive: true })
  writeFileSync(new URL('index.html', dir), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${desc}">
<link rel="icon" href="/WATT%20logo.png">
<link rel="stylesheet" href="/pools/pool.css">
</head>
<body style="--c:${color}">
<nav><div class="wrap"><a class="home" href="/pools/">WATTxchange Pools</a><a href="/pools/wattx/">WATTx</a><a href="/pools/randomx/">RandomX lane</a><a href="${FORM}">Miner setup</a></div></nav>
<main class="wrap">
${main}
</main>
<footer><div class="wrap">WATTxchange Pools. Lane status was last checked on December 23, 2026. <a href="https://explorers.wattxchange.app">Block explorers</a></div></footer>
<script src="/pools/pool.js"></script>
</body>
</html>
`)
}

const PAID = c => `<h2>How you’re paid</h2>
<p>Your share of each WTX block goes straight to your WATTx address, in proportion to the work you did. There’s no balance to withdraw and no minimum. The pool fee is 1%.</p>
${lane(c)?.test ? `<p>The ${c.name} side is a test network. This lane never pays real ${c.sym}, so log in with your WATTx address alone.</p>`
  : `<p>Your ${c.sym} address is for your share of any ${c.name} block the pool finds. It hasn’t found one since it last started in November, so count on WTX only for now.</p>`}`

const others = id => `<h2>Other pools</h2><ul class="coins">${COINS.filter(c => c.id !== id).map(c =>
  `<li><a href="/pools/${c.id}/">${logo(c.logo, 28)}<span>${c.name}<small>${c.algo}</small></span></a></li>`).join('')}</ul>`

const code = (label, text) => `<figure class="code"><figcaption>${label}<button type="button" data-copy>Copy</button></figcaption><pre>${text}</pre></figure>`

// A miner command as a Linux box and a Windows box ('.\\' works in Command Prompt and PowerShell). Pool settings are the same everywhere.
const cmds = (tool, cmd) => cmd.startsWith('URL') ? code(tool, cmd)
  : code(`${tool} on Linux`, './' + cmd) + code(`${tool} on Windows`, '.\\' + cmd.replace(/ \\\n\s*/g, ' ').replace(' ', '.exe '))

for (const c of COINS) {
  const s = state(c), l = lane(c)
  const connect = s === 'open' ? `<h2>Connect</h2>
<p>${l.test ? 'Replace the address' : 'Replace the two addresses'} with your own. The <a href="${FORM}#${c.id}">setup form</a> can check ${l.test ? 'it' : 'them'} and save the file for you.</p>
${cmds(c.tool, c.cmd)}`
    : s === 'paused' ? `<h2>This lane is paused</h2>
<p>The pool has lost its connection to the ${l.test ? c.name + ' test network' : c.name + ' node'}, so it isn’t sending out work. A miner pointed here would earn nothing. Connection details will be here when the lane is back.</p>`
    : s === 'gpu' ? `<h2>Set it up</h2>
<p>It runs on Linux and Windows. You need BOINC, a <a href="https://kesslerathome.org/signup.php">Kessler@Home account</a> and an agent token from your <a href="https://llm-api.wattxchange.app/dashboard">GH0ST_B0Y dashboard</a>. Windows also needs Python and Ollama. The setup form turns it all into one file to run.</p>
<p><a class="btn" href="${FORM}#goosecoin">Set up your GPU</a></p>`
    : `<h2>Not open yet</h2>
<p>${`We run a full ${c.name} node, but the mining server for it isn’t built yet, so there’s no address to point a miner at.`}</p>`
  page(c.id, {
    title: `${c.title || c.name + ' mining pool'} | WATTxchange`, desc: c.lead, color: c.color,
    main: `<header class="top">${logo(c.logo, 72)}<div><h1>${c.title || c.name + ' pool'}</h1><p class="lead">${c.lead}</p></div></header>
<dl class="facts"${c.api ? ` data-api="${c.api}/api/status"` : ''}>
<div><dt>Status</dt><dd>${pill(s)}</dd></div>
<div><dt>${s === 'gpu' ? 'Project' : 'Algorithm'}</dt><dd>${c.algo}</dd></div>
<div><dt>Hardware</dt><dd>${c.gear}</dd></div>
${s === 'open' ? `<div><dt>Port</dt><dd>${l.port}</dd></div>` : ''}
</dl>
<div class="body"><section>
${connect}
${l ? PAID(c) : ''}
${c.more ? `<h2>Good to know</h2><ul class="notes">${c.more.map(m => `<li>${m}</li>`).join('')}</ul>` : ''}
${c.site || c.api ? `<p><a href="${c.site || c.api}">${c.name} block explorer</a></p>` : ''}
</section>
<aside>${others(c.id)}</aside></div>` })
}

const board = `<div class="board">
<div class="row head" aria-hidden="true"><span>Algorithm</span><span>Mined with</span><span>Hardware</span><span>Port</span><span>Status</span></div>
${LANES.map(l => { const c = coin(l.coin), rx = l.coin === 'monero'
  return `<a class="row" href="/pools/${rx ? 'randomx' : c.id}/" style="--c:${c.color}"><span class="algo">${l.algo}</span><span class="with">${logo(c.logo, 28)}${c.name}${l.test ? ' <small>test network</small>' : ''}</span><span>${l.gear}${rx ? ', and GPU for LLM and science' : ''}</span><span class="num">${l.port}</span><span>${pill(l.state)}</span></a>` }).join('\n')}
</div>`

page('', {
  title: 'Mining pools | WATTxchange', desc: 'Merged mining for WATTx on seven algorithms, and a pool page for every mineable chain we run.',
  main: `<header class="top"><div><h1>Mine one chain, get paid on WATTx too</h1>
<p class="lead">Seven merged-mining lanes, one for each algorithm. The same work counts for WATTx and a second coin.</p>
<p><a class="btn" href="${FORM}">Set up a miner</a></p></div></header>
<h2>Lanes</h2>
${board}
<h2>Pools by coin</h2>
<ul class="coins big"><li><a href="/pools/wattx/">${logo('wtx', 40)}<span>WATTx<small>All seven algorithms</small></span></a></li>${COINS.map(c =>
  `<li><a href="/pools/${c.id}/">${logo(c.logo, 40)}<span>${c.name}<small>${c.algo}</small></span>${pill(state(c))}</a></li>`).join('')}</ul>
<h2>Staked chains</h2>
<p>We also run nodes for these. Their blocks come from staking, so there’s nothing to mine.</p>
<ul class="coins">${STAKED.map(s => `<li>${s.site ? `<a href="${s.site}">` : '<div>'}${logo(s.logo, 28)}<span>${s.name}</span>${s.site ? '</a>' : '</div>'}</li>`).join('')}</ul>` })

page('wattx', {
  title: 'WATTx (WTX) mining pool | WATTxchange', desc: 'Mine WATTx on seven algorithms, alone or merged with another coin.', color: '#f5c542',
  main: `<header class="top">${logo('wtx', 72)}<div><h1>WATTx pool</h1><p class="lead">Seven algorithms, so most mining hardware can earn WTX.</p></div></header>
<dl class="facts" data-api="https://wtx-exp.wattxchange.app/api/status" data-only="height"><div><dt>Block reward</dt><dd>50 WTX</dd></div><div><dt>Pool fee</dt><dd>1%</dd></div><div><dt>Lanes open</dt><dd>${LANES.filter(l => l.state === 'open').length} of ${LANES.length}</dd></div></dl>
<h2>Lanes</h2>
${board}
<div class="body"><section>
<h2>Your login</h2>
<p>Your username carries both payout addresses. To mine WATTx alone, use only your WATTx address.</p>
${code('Username', 'PARENT_COIN_ADDRESS+WTX_ADDRESS.rig1')}
<p>The pool refuses a login without a valid WATTx address, so a typo can’t send your WTX to someone else.</p>
<h2>How you’re paid</h2>
<p>Each WTX block pays the connected miners directly, in proportion to the work they did. There’s no balance to withdraw and no minimum.</p>
</section><aside>${others('wattx')}</aside></div>` })

page('randomx', {
  title: 'RandomX lane: CPU mining, LLM and science | WATTxchange', desc: 'Mine with your CPU while your GPU answers LLM jobs and does Kessler@Home science when it’s idle.', color: '#f2d36b',
  main: `<header class="top"><div><h1>One computer, three jobs</h1>
<p class="lead">Your CPU mines RandomX. Your GPU runs the GH0ST_B0Y EV-LLM for you and the network, and does Kessler@Home science for GooseCoin whenever nobody is using it.</p>
<p><a class="btn" href="${FORM}#goosecoin">Set up the GPU</a> <a class="btn alt" href="${FORM}#monero">Set up the CPU</a></p></div></header>
<figure class="shift"><div class="row"><span>CPU</span><div class="bar"><i class="mine" style="flex:1">RandomX mining</i></div></div>
<div class="row"><span>GPU</span><div class="bar"><i class="sci" style="flex:5">Science</i><i class="llm" style="flex:1.6">LLM job</i><i class="wait" style="flex:1.7">Waiting</i><i class="sci" style="flex:4">Science</i><i class="llm" style="flex:2.4">LLM jobs</i><i class="wait" style="flex:1.7">Waiting</i><i class="sci" style="flex:2.5">Science</i></div></div>
<figcaption>Not to scale. LLM jobs always go first. Science returns after about four minutes without one.</figcaption></figure>
<div class="body"><section>
<h2>CPU: Monero and WATTx ${pill('open')}</h2>
${cmds('XMRig', xmrig)}
<p>You’re paid in WTX for your share of each block. The pool hasn’t found a Monero block since it last started in November, so don’t count on XMR.</p>
<h2>GPU: GH0ST_B0Y EV-LLM, then science ${pill('open')}</h2>
<p>It runs on Linux and Windows. You need BOINC, a <a href="https://kesslerathome.org/signup.php">Kessler@Home account</a> and an agent token from your <a href="https://llm-api.wattxchange.app/dashboard">GH0ST_B0Y dashboard</a>. Windows also needs Python and Ollama. The setup form turns it all into one file to run.</p>
<ul class="notes"><li>LLM work goes first, whether it’s your own chat in Ollama or a job from another user. Science pauses and frees the GPU. In our test on an RTX 2080 Super, short jobs were answered in 3 to 7 seconds.</li>
<li>Each interruption cost that test about 20 seconds of science.</li>
<li>You choose how much GPU time science may use, to keep the card cooler.</li>
<li>To be paid GOOSE for science, link your Kessler@Home account to your address in the GooseCoin wallet.</li></ul>
</section><aside>${others('monero')}</aside></div>` })
