import type { TxType } from '../lib/types'
import { useHashParam } from '../state/hash'
import { useStore } from '../state/store'
import { download, toCsv } from '../lib/backup'
import { Segmented } from '../components/ui'
import { TxList } from '../components/TxList'

export function Transactions() {
  const { data, today } = useStore()
  const [type, setType] = useHashParam<TxType | 'all'>('type', ['all', 'saving', 'invest', 'redeem', 'withdrawal'], 'all')
  const rows = data.transactions.filter((t) => type === 'all' || t.type === type)
  return (
    <>
      <div className="page-head">
        <h1>Transactions</h1>
        <button className="btn" disabled={!data.transactions.length} onClick={() => download(`money-challenge-transactions-${today}.csv`, 'text/csv;charset=utf-8', toCsv(data))}>Export CSV</button>
      </div>
      <Segmented<TxType | 'all'>
        label="Filter by type" value={type} onChange={setType}
        options={[['all', 'All'], ['saving', 'Saved'], ['invest', 'Moved to fund'], ['redeem', 'Redeemed'], ['withdrawal', 'Withdrawn']]}
      />
      <section className="panel"><TxList key={type} rows={rows} empty={data.transactions.length ? 'No transactions of this type.' : 'No transactions yet. Open a day on the challenge board to record your first saving.'} /></section>
    </>
  )
}
