'use client'

import QuoteDomPdfButton from '@/components/QuoteDomPdfButton'
import PrintButton from '@/components/PrintButton'
import MyLedgerEntriesDocument, {
  type MyLedgerEntriesPrintData,
} from '@/components/MyLedgerEntriesDocument'

export default function MyLedgerEntriesPrintLive({
  data,
}: {
  data: MyLedgerEntriesPrintData
}) {
  const fileName = `my-ledger-${data.userName}`

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap gap-2">
        <QuoteDomPdfButton
          quoteNumber={fileName}
          shellId="my-ledger-entries-shell"
          missingLabel="找不到帳目列表內容"
        />
        <PrintButton />
      </div>
      <MyLedgerEntriesDocument data={data} />
    </div>
  )
}
