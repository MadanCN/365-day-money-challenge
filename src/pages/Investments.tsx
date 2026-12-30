import { useState } from 'react'
import { useStore } from '../state/store'
import { fmtNav, fmtUnits, inr, signedInr } from '../lib/money'
import { fromUnits } from '../lib/ledger'
import { longDate } from '../lib/dates'
import { TradeDialog, ValueDialog, WithdrawDialog } from '../components/MoneyDialogs'
import { TxList } from '../components/TxList'
import { Gain } from '../components/ui'

type Open = { kind: 'invest' | 'redeem' | 'withdraw' | 'value'; fund?: string } | null

export function Investments() {
  const { portfolio: p, data } = useStore()
  const [open, setOpen] = useState<Open>(null)
  const close = () => setOpen(null)
  const holdings = p.holdings.filter((h) => h.units > 0 || h.realised !== 0)
  const trades = data.transactions.filter((t) => t.type === 'invest' || t.type === 'redeem')
  const hasUnits = holdings.some((h) => h.units > 0)
  return (
    <>
      <h1>Investments</h1>
      <section className="money-map" aria-label="Where your money is">
        <div className="net"><h2>Total net savings</h2><strong>{inr(p.net)}</strong></div>
        <div className="split" aria-hidden="true">
          {p.cash > 0 && <span className="cash" style={{ flexGrow: p.cash }} />}
          {p.value > 0 && <span className="fund" style={{ flexGrow: p.value }} />}
        </div>
        <dl>
          <div><dt><i className="cash" />Saved, not invested</dt><dd>{inr(p.cash)}</dd></div>
          <div><dt><i className="fund" />Current value of funds</dt><dd>{inr(p.value)}</dd></div>
          <div><dt>Invested in those funds</dt><dd>{inr(p.invested)}</dd></div>
        </dl>
      </section>
      <div className="button-row">
        <button className="btn primary" onClick={() => setOpen({ kind: 'invest' })} disabled={p.cash <= 0}>Move savings into a fund</button>
        <button className="btn" onClick={() => setOpen({ kind: 'redeem' })} disabled={!hasUnits}>Redeem</button>
        <button className="btn" onClick={() => setOpen({ kind: 'withdraw' })} disabled={p.cash <= 0}>Withdraw from savings</button>
      </div>
      <section className="panel">
        <h2>Gains and losses</h2>
        <dl className="figures">
          <div><dt>Total invested so far</dt><dd>{inr(p.investedGross)}</dd></div>
          <div><dt>Total redeemed</dt><dd>{inr(p.redeemed)}</dd></div>
          <div><dt>Unrealised</dt><dd><Gain paise={p.unrealised}>{signedInr(p.unrealised)}</Gain></dd></div>
          <div><dt>Realised</dt><dd><Gain paise={p.realised}>{signedInr(p.realised)}</Gain></dd></div>
        </dl>
        <p className="reconcile">
          {inr(p.saved)} saved − {inr(p.withdrawn)} withdrawn {p.realised + p.unrealised < 0 ? '−' : '+'} {inr(Math.abs(p.realised + p.unrealised))} {p.realised + p.unrealised < 0 ? 'losses' : 'gains'} = {inr(p.net)}.
          Moving money between savings and funds never changes the amount saved.
        </p>
      </section>
      <section className="panel">
        <h2>Funds</h2>
        {!holdings.length ? <p className="empty">{p.cash > 0 ? 'No investments yet. Move savings into a fund to start tracking one.' : 'No investments yet. Save towards a day first, then move that money into a fund.'}</p> : (
          <div className="table-wrap">
            <table className="stack">
              <thead><tr><th>Fund</th><th className="num">Units</th><th className="num">Invested</th><th className="num">Latest NAV</th><th className="num">Value</th><th className="num">Unrealised</th><th className="num">Realised</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {holdings.map((h) => (
                  <tr key={h.fund.id}>
                    <th scope="row">{h.fund.name}<small>{h.fund.category}</small></th>
                    <td data-l="Units" className="num">{fmtUnits(fromUnits(h.units))}</td>
                    <td data-l="Invested" className="num">{inr(h.cost)}</td>
                    <td data-l="Latest NAV" className="num">{h.nav ? fmtNav(h.nav) : '–'}<small>{h.navDate && (h.navFromTrade ? `From your ${longDate(h.navDate)} trade` : longDate(h.navDate))}</small></td>
                    <td data-l="Value" className="num"><strong>{inr(h.value)}</strong></td>
                    <td data-l="Unrealised" className="num"><Gain paise={h.unrealised}>{signedInr(h.unrealised)}</Gain></td>
                    <td data-l="Realised" className="num"><Gain paise={h.realised}>{signedInr(h.realised)}</Gain></td>
                    <td className="row-actions">
                      {h.units > 0 && <><button className="link" onClick={() => setOpen({ kind: 'value', fund: h.fund.id })}>Update value</button><button className="link" onClick={() => setOpen({ kind: 'redeem', fund: h.fund.id })}>Redeem</button></>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="hint">Values use only the NAVs you enter; nothing is fetched or estimated. Realised gains are worked out first-in, first-out.</p>
      </section>
      <section className="panel"><h2>Investment history</h2><TxList rows={trades} empty="Investments and redemptions you record will be listed here." /></section>
      {open?.kind === 'invest' && <TradeDialog type="invest" onClose={close} />}
      {open?.kind === 'redeem' && <TradeDialog type="redeem" fundId={open.fund} onClose={close} />}
      {open?.kind === 'withdraw' && <WithdrawDialog onClose={close} />}
      {open?.kind === 'value' && <ValueDialog fundId={open.fund!} onClose={close} />}
    </>
  )
}
