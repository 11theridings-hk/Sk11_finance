'use client'

import React, { useState, useEffect, useMemo, useRef } from 'react'
import { getReportRecords, getReportActivities, getReportContracts, ReportFilter } from '../actions/report'
import { requestModifyRecord } from '../actions/modify'
import { deleteRecord } from '../actions/record'
import { loadClientPdfLibs, loadJSZip } from '@/lib/client-pdf'
import { createTranslator, formatCurrency, type Locale } from '@/lib/i18n'
import { compressImage, MAX_PDF_PAGES, prepareAttachments, type ClientAttachment } from '@/lib/image'
import {
  buildCsv,
  buildSimpleXlsx,
  collectAttachmentUrls,
  csvEscape,
  downloadBlob,
  packRecordAttachments,
  ymdStamp,
} from '@/lib/ledgerExportPack'
import OcrNoteButton, { type OcrResolvedPayload } from '@/components/OcrNoteButton'
import LedgerAttachmentKindSelect from '@/components/LedgerAttachmentKindSelect'
import type { LedgerAttachmentKindValue } from '@/lib/ledgerAttachment'
import RecordDetailModal from '../RecordDetailModal'
import {
  type ReportTab,
  REPORT_COLUMNS_BY_TAB,
  defaultVisibleIds,
  loadVisibleColumnIds,
  saveVisibleColumnIds,
  isColumnVisible,
} from '@/lib/reportColumns'
import {
  type PageOrientation,
  type PageOrientationPreference,
  type ReportSortDir,
  type ReportSortKey,
  LANDSCAPE_COLUMN_THRESHOLD,
  loadPageOrientationPreference,
  resolvePageOrientation,
  savePageOrientationPreference,
  sortReportRows,
  summaryBarColumnCenters,
} from '@/lib/reportLayout'

function categoryPath(item: any) {
  return [item?.category?.name, item?.subCategory?.name, item?.thirdCategory?.name].filter(Boolean).join(' / ') || '-'
}

function attachmentCountOf(item: any) {
  const listed = Array.isArray(item?.attachments) ? item.attachments.length : 0
  if (listed > 0) return listed
  return item?.attachmentUrl ? 1 : 0
}

function recordStatusLabel(t: (key: any) => string, status: string | null | undefined) {
  if (status === 'PENDING') return t('pendingApproval')
  if (status === 'PENDING_PAYMENT') return t('pendingPayment')
  if (status === 'REJECTED') return t('reviewerRejected')
  return t('approvedStored')
}

function recordStatusClass(status: string | null | undefined) {
  if (status === 'PENDING') return 'bg-[#FF9500]/10 text-[#FF9500]'
  if (status === 'PENDING_PAYMENT') return 'bg-[#5856D6]/10 text-[#5856D6]'
  if (status === 'REJECTED') return 'bg-[#FF3B30]/10 text-[#FF3B30]'
  return 'bg-[#34C759]/10 text-[#34C759]'
}


type Props = {
  categories: any[]
  users: any[]
  pools: any[]
  locale: Locale
}

export default function ReportClient({ categories, users, pools, locale }: Props) {
  const t = createTranslator(locale)
  const dateLocale = locale === 'en' ? 'en-HK' : 'zh-HK'
  const [reportTab, setReportTab] = useState<ReportTab>('records')
  const [exportLocale, setExportLocale] = useState<Locale>(locale)
  const [visibleColumnIds, setVisibleColumnIds] = useState<string[]>(() =>
    defaultVisibleIds(REPORT_COLUMNS_BY_TAB.records)
  )
  const [columnsPanelOpen, setColumnsPanelOpen] = useState(false)
  const [pageOrientationPref, setPageOrientationPref] = useState<PageOrientationPreference>('auto')
  const [sortBy, setSortBy] = useState<ReportSortKey>('date')
  const [sortDir, setSortDir] = useState<ReportSortDir>('desc')
  const [recordType, setRecordType] = useState<'ALL' | 'INCOME' | 'EXPENSE'>('ALL')

  useEffect(() => {
    setExportLocale(locale)
  }, [locale])

  useEffect(() => {
    setVisibleColumnIds(loadVisibleColumnIds(reportTab))
  }, [reportTab])

  useEffect(() => {
    // Clamp sort key to dimensions available on the current tab
    if (reportTab === 'activities' && (sortBy === 'type' || sortBy === 'status' || sortBy === 'pool')) {
      setSortBy('date')
    } else if (reportTab === 'contracts' && sortBy === 'status') {
      setSortBy('date')
    }
  }, [reportTab, sortBy])

  useEffect(() => {
    setPageOrientationPref(loadPageOrientationPreference())
  }, [])

  const columnDefs = REPORT_COLUMNS_BY_TAB[reportTab]
  const visibleSet = useMemo(() => new Set(visibleColumnIds), [visibleColumnIds])
  const showCol = (id: string) => isColumnVisible(visibleSet, id)

  const effectiveOrientation: PageOrientation = useMemo(
    () => resolvePageOrientation(pageOrientationPref, visibleColumnIds.length),
    [pageOrientationPref, visibleColumnIds.length]
  )

  const setOrientationPreference = (value: PageOrientationPreference) => {
    setPageOrientationPref(value)
    savePageOrientationPreference(value)
  }

  const toggleColumn = (id: string) => {
    setVisibleColumnIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      // Keep at least one data column
      if (next.length === 0) return prev
      saveVisibleColumnIds(reportTab, next)
      return next
    })
  }

  const selectAllColumns = () => {
    const next = defaultVisibleIds(columnDefs)
    saveVisibleColumnIds(reportTab, next)
    setVisibleColumnIds(next)
  }

  const resetColumns = () => {
    const next = defaultVisibleIds(columnDefs)
    saveVisibleColumnIds(reportTab, next)
    setVisibleColumnIds(next)
  }

  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [noteKeyword, setNoteKeyword] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [subCategoryId, setSubCategoryId] = useState('')
  const [thirdCategoryId, setThirdCategoryId] = useState('')
  const [poolId, setPoolId] = useState('')
  const [status, setStatus] = useState<'APPROVED' | 'PENDING' | 'PENDING_PAYMENT' | 'ALL'>('APPROVED')
  const [userId, setUserId] = useState('')
  const [activityVisibility, setActivityVisibility] = useState<'ALL' | 'PUBLIC' | 'PRIVATE'>('ALL')
  const [contractType, setContractType] = useState<'ALL' | 'INCOME' | 'EXPENSE'>('ALL')

  const [records, setRecords] = useState<any[]>([])
  const [activities, setActivities] = useState<any[]>([])
  const [contracts, setContracts] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [fontBase64, setFontBase64] = useState<string | null>(null)
  const hubDeepLinkBootstrapped = useRef(false)

  const [editingRecord, setEditingRecord] = useState<any>(null)
  const [selectedRecord, setSelectedRecord] = useState<any>(null)
  const [editDate, setEditDate] = useState('')
  const [editType, setEditType] = useState<'INCOME' | 'EXPENSE'>('EXPENSE')
  const [editCategoryId, setEditCategoryId] = useState('')
  const [editSubCategoryId, setEditSubCategoryId] = useState('')
  const [editThirdCategoryId, setEditThirdCategoryId] = useState('')
  const [editAmount, setEditAmount] = useState('')
  const [editContent, setEditContent] = useState('')
  const [editNote, setEditNote] = useState('')
  const [editAttachments, setEditAttachments] = useState<ClientAttachment[]>([])
  const [ocrAttachmentIndex, setOcrAttachmentIndex] = useState(0)
  const [editAttachmentNote, setEditAttachmentNote] = useState('')
  const [editLedgerKind, setEditLedgerKind] = useState<LedgerAttachmentKindValue>('PAYMENT_NOTICE')
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false)

  const currentCategory = categories.find((item) => item.id === categoryId)
  const currentSubCategory = currentCategory?.children?.find((item: any) => item.id === subCategoryId)
  const editCurrentCategory = categories.find((item) => item.id === editCategoryId)
  const editCurrentSubCategory = editCurrentCategory?.children?.find((item: any) => item.id === editSubCategoryId)

  const activeCount =
    reportTab === 'records' ? records.length : reportTab === 'activities' ? activities.length : contracts.length

  const sortedRecords = useMemo(
    () => sortReportRows(records, sortBy, sortDir),
    [records, sortBy, sortDir]
  )
  const sortedActivities = useMemo(() => {
    const key: ReportSortKey = sortBy === 'type' || sortBy === 'status' || sortBy === 'pool' ? 'date' : sortBy
    return sortReportRows(activities, key, sortDir)
  }, [activities, sortBy, sortDir])
  const sortedContracts = useMemo(() => {
    const key: ReportSortKey = sortBy === 'status' ? 'date' : sortBy
    return sortReportRows(contracts, key, sortDir)
  }, [contracts, sortBy, sortDir])

  const handleEditClick = (record: any) => {
    setEditingRecord(record)
    setEditDate(new Date(record.date).toISOString().split('T')[0])
    setEditType(record.type as 'INCOME' | 'EXPENSE')
    setEditCategoryId(record.categoryId)
    setEditSubCategoryId(record.subCategoryId || '')
    setEditThirdCategoryId(record.thirdCategoryId || '')
    setEditAmount(Math.abs(record.amount).toString())
    setEditContent(record.content || '')
    setEditNote(record.note || '')
    setEditAttachments([])
    setOcrAttachmentIndex(0)
    setEditAttachmentNote('')
    setEditLedgerKind('PAYMENT_NOTICE')
  }

  const submitEdit = async () => {
    if (!editCategoryId || !editAmount) return alert(t('selectedCategoryMissing'))
    setIsSubmittingEdit(true)

    let finalAmount = parseFloat(editAmount)
    if (editType === 'EXPENSE') finalAmount = -Math.abs(finalAmount)
    else finalAmount = Math.abs(finalAmount)

    const res = await requestModifyRecord(editingRecord.id, {
      type: editType,
      date: editDate,
      categoryId: editCategoryId,
      subCategoryId: editSubCategoryId,
      thirdCategoryId: editThirdCategoryId,
      amount: finalAmount,
      content: editContent,
      note: editNote,
      poolId: editingRecord.poolId,
      attachments:
        editAttachments.length > 0
          ? editAttachments.map((a) => ({
              url: a.url,
              size: a.size,
              note: a.note || editAttachmentNote || undefined,
              ledgerKind: editLedgerKind,
            }))
          : undefined,
    })

    if (res.success) {
      alert(t('modifyRequestSubmitted'))
      setEditingRecord(null)
      handleSearch()
    } else {
      alert(`${t('submitFailed')}: ${res.error}`)
    }
    setIsSubmittingEdit(false)
  }

  const removeEditAttachmentAt = (index: number) => {
    const next = editAttachments.filter((_, i) => i !== index)
    let nextOcr = ocrAttachmentIndex
    if (index < ocrAttachmentIndex) nextOcr = ocrAttachmentIndex - 1
    else if (index === ocrAttachmentIndex) nextOcr = 0
    nextOcr = Math.min(nextOcr, Math.max(0, next.length - 1))
    setEditAttachments(next)
    setOcrAttachmentIndex(nextOcr)
    setEditAttachmentNote(next[nextOcr]?.note || '')
  }

  const handleEditAttachmentChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const result = await prepareAttachments(file)
      if (result.truncated) {
        alert(
          t('pdfPagesTruncated')
            .replace('{{total}}', String(result.totalPages))
            .replace('{{max}}', String(MAX_PDF_PAGES))
        )
      }
      setEditAttachments(result.attachments)
      setOcrAttachmentIndex(0)
      setEditAttachmentNote(result.attachments[0]?.note || '')
    } catch {
      try {
        const fallback = await compressImage(file, 200)
        setEditAttachments([fallback])
        setOcrAttachmentIndex(0)
        setEditAttachmentNote(fallback.note || '')
      } catch {
        alert(t('imageCompressionFailed'))
      }
    }
  }

  const appendRecognizedText = (payload: OcrResolvedPayload | string) => {
    if (typeof payload === 'string') {
      setEditContent((current) => (current.trim() ? `${current.trim()}\n${payload}` : payload))
      return
    }
    if (payload.amount != null) {
      setEditAmount(String(Math.abs(payload.amount)))
    }
    if (payload.contentText) {
      setEditContent((current) =>
        current.trim() ? `${current.trim()}\n${payload.contentText}` : payload.contentText
      )
    }
    if (payload.noteText) {
      setEditNote((current) => (current.trim() ? `${current.trim()}\n${payload.noteText}` : payload.noteText))
    }
    if (payload.attachmentMemo) {
      const ocrIndex =
        payload.pageIndexes?.find((index) => editAttachments[index]) ??
        (editAttachments[ocrAttachmentIndex] ? ocrAttachmentIndex : 0)
      setEditAttachmentNote(payload.attachmentMemo)
      setEditAttachments((prev) =>
        prev.map((item, index) => (index === ocrIndex ? { ...item, note: payload.attachmentMemo } : item))
      )
    }
  }

  const handleDeleteRecord = async (recordId: string) => {
    if (!window.confirm(t('deleteRecordConfirm'))) return
    setLoading(true)
    const res = await deleteRecord(recordId)
    if (res.success) {
      handleSearch()
      return
    }
    alert(res.error)
    setLoading(false)
  }

  // Entity Hub deep-link: /report?categoryId=…&open=recordId
  useEffect(() => {
    if (typeof window === 'undefined' || hubDeepLinkBootstrapped.current) return
    hubDeepLinkBootstrapped.current = true

    const params = new URLSearchParams(window.location.search)
    const cat = params.get('categoryId') || ''
    const openId = params.get('open')
    if (!cat && !openId) return

    if (cat) setCategoryId(cat)

    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const filter: ReportFilter = { status: 'APPROVED', sortBy: 'date', sortDir: 'desc' }
        if (cat) filter.categoryId = cat
        const rows = await getReportRecords(filter)
        if (cancelled) return
        setRecords(rows)
        if (openId) {
          const match = rows.find((row) => row.id === openId)
          if (match) setSelectedRecord(match)
          const url = new URL(window.location.href)
          if (url.searchParams.has('open')) {
            url.searchParams.delete('open')
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
          }
        }
      } catch (err) {
        console.error(err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const loadFont = async () => {
      try {
        const fontUrl = '/fonts/NotoSansSC-Regular.ttf'
        const res = await fetch(fontUrl)
        if (!res.ok) {
          throw new Error('字体文件获取失败: ' + res.statusText)
        }
        const buffer = await res.arrayBuffer()

        let binary = ''
        const bytes = new Uint8Array(buffer)
        const len = bytes.byteLength
        for (let i = 0; i < len; i++) {
          binary += String.fromCharCode(bytes[i])
        }
        const base64 = window.btoa(binary)
        setFontBase64(base64)
      } catch (err) {
        console.error('加载中文字体失败:', err)
      }
    }
    loadFont()
  }, [])

  const buildDateRange = () => {
    const range: { startDate?: Date; endDate?: Date } = {}
    if (startDate) range.startDate = new Date(startDate)
    if (endDate) {
      const end = new Date(endDate)
      end.setHours(23, 59, 59, 999)
      range.endDate = end
    }
    return range
  }

  const timeRangeLabel = () => {
    if (startDate && endDate) return `${startDate} – ${endDate}`
    if (startDate) return `${startDate} –`
    if (endDate) return `– ${endDate}`
    return t('allTime')
  }

  const handleSearch = async () => {
    setLoading(true)
    const range = buildDateRange()

    try {
      if (reportTab === 'records') {
        const filter: ReportFilter = { ...range, status, sortBy, sortDir }
        if (categoryId) filter.categoryId = categoryId
        if (subCategoryId) filter.subCategoryId = subCategoryId
        if (thirdCategoryId) filter.thirdCategoryId = thirdCategoryId
        if (poolId) filter.poolId = poolId
        if (userId) filter.userId = userId
        if (noteKeyword.trim()) filter.noteKeyword = noteKeyword.trim()
        if (recordType !== 'ALL') filter.type = recordType
        setRecords(await getReportRecords(filter))
      } else if (reportTab === 'activities') {
        setActivities(await getReportActivities({
          ...range,
          userId: userId || undefined,
          noteKeyword: noteKeyword.trim() || undefined,
          visibility: activityVisibility,
          categoryId: categoryId === '__none__' ? undefined : categoryId || undefined,
          uncategorizedOnly: categoryId === '__none__',
        }))
      } else {
        setContracts(await getReportContracts({
          ...range,
          userId: userId || undefined,
          noteKeyword: noteKeyword.trim() || undefined,
          type: contractType,
          categoryId: categoryId || undefined,
          poolId: poolId || undefined,
        }))
      }
    } catch (err) {
      console.error(err)
      alert(t('queryFailed'))
    } finally {
      setLoading(false)
    }
  }

  const createPdfDoc = async (orientation: 'portrait' | 'landscape' = 'portrait') => {
    const { jsPDF, autoTable } = await loadClientPdfLibs()
    const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' })
    if (fontBase64) {
      doc.addFileToVFS('NotoSansSC-Regular.ttf', fontBase64)
      doc.addFont('NotoSansSC-Regular.ttf', 'NotoSansSC', 'normal')
      doc.addFont('NotoSansSC-Regular.ttf', 'NotoSansSC', 'bold')
      doc.setFont('NotoSansSC')
    }
    return { doc, autoTable }
  }

  const pdfFont = () => (fontBase64 ? 'NotoSansSC' : 'helvetica')

  const exportListPdf = async () => {
    const t = createTranslator(exportLocale)
    const dateLocale = exportLocale === 'en' ? 'en-HK' : 'zh-HK'
    const locale = exportLocale
    const orientation = effectiveOrientation
    const exportRows = sortedRecords

    if (exportRows.length === 0) {
      alert(t('noDataToExport'))
      return
    }

    const totalCount = exportRows.length
    let totalIncome = 0
    let totalExpense = 0
    exportRows.forEach(r => {
      const val = Math.abs(r.amount)
      if (r.type === 'INCOME') totalIncome += val
      else if (r.type === 'EXPENSE') totalExpense += val
    })
    const balance = totalIncome - totalExpense

    const { doc, autoTable } = await createPdfDoc(orientation)
    const pageW = doc.internal.pageSize.getWidth()
    const marginX = 10

    doc.setFillColor(236, 242, 255)
    doc.rect(0, 0, pageW, 28, 'F')
    if (fontBase64) doc.setFont('NotoSansSC', 'bold')
    doc.setFontSize(18)
    doc.setTextColor(0, 122, 255)
    doc.text(t('financeSummaryReport'), pageW / 2, 12, { align: 'center' })
    if (fontBase64) doc.setFont('NotoSansSC', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(90, 90, 100)
    doc.text(`${t('statisticsPeriod')}: ${timeRangeLabel()}  ·  ${t('totalTransactions')}: ${totalCount}`, pageW / 2, 20, { align: 'center' })

    const categoryName = categoryId ? categories.find(c => c.id === categoryId)?.name || t('unknown') : t('all')
    const roleName = userId ? users.find(u => u.id === userId)?.roleName || t('unknown') : t('all')
    const poolName = poolId ? pools.find(p => p.id === poolId)?.name || t('unknown') : t('all')
    const typeName =
      recordType === 'INCOME' ? t('income') : recordType === 'EXPENSE' ? t('expense') : t('all')
    doc.setTextColor(130, 130, 140)
    doc.text(
      `${t('filterSummary')}: ${t('type')}[${typeName}] · ${t('category')}[${categoryName}] · ${t('pool')}[${poolName}] · ${t('role')}[${roleName}] · ${t('reportNoteSearch')}[${noteKeyword.trim() || t('all')}]`,
      marginX,
      34
    )

    doc.setDrawColor(220, 225, 235)
    doc.setFillColor(250, 251, 253)
    const summaryBarX = marginX
    const summaryBarW = pageW - marginX * 2
    doc.roundedRect(summaryBarX, 38, summaryBarW, 22, 2, 2, 'FD')
    if (fontBase64) doc.setFont('NotoSansSC', 'bold')
    const summaryItems: { text: string; color: [number, number, number] }[] = [
      { text: `${t('totalIncome')}: ${totalIncome.toFixed(2)}`, color: [52, 199, 89] },
      { text: `${t('totalExpense')}: ${totalExpense.toFixed(2)}`, color: [255, 59, 48] },
      {
        text: `${t('balance')}: ${balance >= 0 ? '+' : ''}${balance.toFixed(2)}`,
        color: [30, 30, 40],
      },
    ]
    const summaryCenters = summaryBarColumnCenters(summaryBarX, summaryBarW, summaryItems.length)
    const summaryColW = summaryBarW / summaryItems.length
    const summaryPad = 4
    let summaryFontSize = orientation === 'portrait' ? 10 : 11
    doc.setFontSize(summaryFontSize)
    for (const item of summaryItems) {
      while (summaryFontSize > 7.5 && doc.getTextWidth(item.text) > summaryColW - summaryPad * 2) {
        summaryFontSize -= 0.5
        doc.setFontSize(summaryFontSize)
      }
    }
    summaryItems.forEach((item, i) => {
      doc.setTextColor(item.color[0], item.color[1], item.color[2])
      doc.text(item.text, summaryCenters[i], 51, { align: 'center' })
    })

    const categoryStats: Record<string, number> = {}
    let totalExpenseMerged = 0
    exportRows.filter(r => r.type === 'EXPENSE').forEach(r => {
      const catName = r.category?.name || t('uncategorized')
      const val = Math.abs(r.amount)
      categoryStats[catName] = (categoryStats[catName] || 0) + val
      totalExpenseMerged += val
    })

    let yPos = 70
    if (fontBase64) doc.setFont('NotoSansSC', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(50, 50, 50)
    doc.text(t('categoryExpenseStats'), marginX, yPos)
    yPos += 8
    if (fontBase64) doc.setFont('NotoSansSC', 'normal')
    doc.setFontSize(9)
    Object.entries(categoryStats).sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([name, amount], index) => {
      const percentage = totalExpenseMerged > 0 ? amount / totalExpenseMerged : 0
      doc.setTextColor(70, 70, 80)
      doc.text(`${name}: ${amount.toFixed(2)} (${(percentage * 100).toFixed(1)}%)`, marginX, yPos)
      doc.setFillColor(230, 232, 238)
      doc.roundedRect(marginX + 95, yPos - 3.5, 100, 5, 1.5, 1.5, 'F')
      const colors = [[0, 122, 255], [52, 199, 89], [255, 149, 0], [255, 59, 48], [88, 86, 214]]
      const color = index < colors.length ? colors[index] : [142, 142, 147]
      doc.setFillColor(color[0], color[1], color[2])
      doc.roundedRect(marginX + 95, yPos - 3.5, Math.max(100 * percentage, 1), 5, 1.5, 1.5, 'F')
      yPos += 9
    })

    doc.addPage('a4', orientation)
    if (fontBase64) doc.setFont('NotoSansSC', 'bold')
    doc.setFontSize(13)
    doc.setTextColor(30, 30, 40)
    doc.text(t('detailListReport'), marginX, 12)
    if (fontBase64) doc.setFont('NotoSansSC', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(90, 90, 100)
    doc.text(
      `${t('totalIncome')}: ${totalIncome.toFixed(2)}   ${t('totalExpense')}: ${totalExpense.toFixed(2)}   ${t('balance')}: ${balance.toFixed(2)}`,
      marginX,
      19
    )

    const rowCells = (r: any) => {
      const cells: { id: string; value: string }[] = [
        { id: 'recordIdShort', value: r.id.slice(-8) },
        { id: 'date', value: new Date(r.date).toLocaleDateString(dateLocale) },
        { id: 'type', value: r.type === 'INCOME' ? t('income') : t('expense') },
        { id: 'category', value: r.category?.name || '-' },
        { id: 'category:sub', value: r.subCategory?.name || '-' },
        { id: 'category:grand', value: r.thirdCategory?.name || '-' },
        { id: 'pool', value: r.pool?.name || '-' },
        { id: 'role', value: r.user?.roleName || '-' },
        { id: 'amount', value: formatCurrency(locale, r.amount) },
        { id: 'content', value: r.content || '-' },
        { id: 'attachmentCount', value: String(attachmentCountOf(r)) },
        { id: 'note', value: r.note || '-' },
        { id: 'status', value: recordStatusLabel(t, r.status) },
      ]
      return cells
        .filter((c) => {
          if (c.id.startsWith('category')) return showCol('category')
          return showCol(c.id)
        })
        .map((c) => c.value)
    }

    const tableData = exportRows.map(rowCells)

    const headCells: { id: string; label: string }[] = [
      { id: 'recordIdShort', label: t('recordIdShort') },
      { id: 'date', label: t('date') },
      { id: 'type', label: t('type') },
      { id: 'category', label: t('mainCategory') },
      { id: 'category:sub', label: t('subCategory') },
      { id: 'category:grand', label: t('grandCategory') },
      { id: 'pool', label: t('pool') },
      { id: 'role', label: t('role') },
      { id: 'amount', label: t('amount') },
      { id: 'content', label: t('content') },
      { id: 'attachmentCount', label: t('attachmentCount') },
      { id: 'note', label: t('note') },
      { id: 'status', label: t('status') },
    ]
    const head = headCells
      .filter((c) => {
        if (c.id.startsWith('category')) return showCol('category')
        return showCol(c.id)
      })
      .map((c) => c.label)

    autoTable(doc, {
      startY: 24,
      head: [head],
      body: tableData,
      styles: {
        font: pdfFont(),
        fontSize: orientation === 'portrait' ? 6.5 : 7,
        cellPadding: 1.4,
        overflow: 'linebreak',
        valign: 'middle',
      },
      headStyles: {
        fillColor: [0, 122, 255],
        textColor: 255,
        font: pdfFont(),
        fontSize: orientation === 'portrait' ? 6.5 : 7,
        fontStyle: 'bold',
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: marginX, right: marginX },
    })

    const fileBase = locale === 'en' ? 'financial-report' : '財務報表_明細列表'
    const orientSuffix = orientation === 'landscape' ? (locale === 'en' ? '-landscape' : '_橫向') : (locale === 'en' ? '-portrait' : '_直向')
    doc.save(`${fileBase}${orientSuffix}.pdf`)
  }

  const exportActivityListPdf = async () => {
    const t = createTranslator(exportLocale)
    const dateLocale = exportLocale === 'en' ? 'en-HK' : 'zh-HK'
    const locale = exportLocale
    const orientation = effectiveOrientation
    const exportRows = sortedActivities

    if (exportRows.length === 0) {
      alert(t('noDataToExport'))
      return
    }

    const { doc, autoTable } = await createPdfDoc(orientation)
    const pageW = doc.internal.pageSize.getWidth()
    const marginX = 10

    doc.setFillColor(236, 242, 255)
    doc.rect(0, 0, pageW, 24, 'F')
    if (fontBase64) doc.setFont('NotoSansSC', 'bold')
    doc.setFontSize(16)
    doc.setTextColor(0, 122, 255)
    doc.text(t('activityListReport'), pageW / 2, 11, { align: 'center' })
    if (fontBase64) doc.setFont('NotoSansSC', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(90, 90, 100)
    doc.text(`${t('statisticsPeriod')}: ${timeRangeLabel()}  ·  ${exportRows.length} ${t('resultCount')}`, pageW / 2, 18, { align: 'center' })

    const activityHeadMeta = [
      { id: 'recordIdShort', label: t('recordIdShort') },
      { id: 'activityTitle', label: t('activityTitle') },
      { id: 'activityDate', label: t('activityDate') },
      { id: 'category', label: t('categoryPath') },
      { id: 'reminderDays', label: t('reminderDays') },
      { id: 'activityVisibility', label: t('activityVisibility') },
      { id: 'role', label: t('role') },
      { id: 'attachmentCount', label: t('attachmentCount') },
      { id: 'content', label: t('content') },
      { id: 'note', label: t('note') },
    ]
    const activityHead = activityHeadMeta.filter((c) => showCol(c.id)).map((c) => c.label)

    const tableData = exportRows.map((a) => {
      const map: Record<string, string> = {
        recordIdShort: a.id.slice(-8),
        activityTitle: a.title || '-',
        activityDate: new Date(a.eventDate).toLocaleDateString(dateLocale),
        category: categoryPath(a),
        reminderDays: String(a.reminderDays ?? '-'),
        activityVisibility: a.visibility === 'PRIVATE' ? t('privateActivity') : t('publicActivity'),
        role: a.user?.roleName || '-',
        attachmentCount: String(attachmentCountOf(a)),
        content: a.content || '-',
        note: a.note || '-',
      }
      return activityHeadMeta.filter((c) => showCol(c.id)).map((c) => map[c.id])
    })

    autoTable(doc, {
      startY: 28,
      head: [activityHead],
      body: tableData,
      styles: { font: pdfFont(), fontSize: orientation === 'portrait' ? 7 : 8, cellPadding: 1.6, overflow: 'linebreak' },
      headStyles: { fillColor: [0, 122, 255], textColor: 255, font: pdfFont(), fontSize: orientation === 'portrait' ? 7 : 8, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: marginX, right: marginX },
    })

    doc.save(locale === 'en' ? 'activity-report.pdf' : '活動列表報表.pdf')
  }

  const exportActivityListCsv = () => {
    const t = createTranslator(exportLocale)
    const dateLocale = exportLocale === 'en' ? 'en-HK' : 'zh-HK'
    const exportRows = sortedActivities

    if (exportRows.length === 0) {
      alert(t('noDataToExport'))
      return
    }

    const activityHeadMeta = [
      { id: 'recordIdShort', label: t('recordIdShort') },
      { id: 'activityTitle', label: t('activityTitle') },
      { id: 'activityDate', label: t('activityDate') },
      { id: 'category', label: t('categoryPath') },
      { id: 'reminderDays', label: t('reminderDays') },
      { id: 'activityVisibility', label: t('activityVisibility') },
      { id: 'role', label: t('role') },
      { id: 'attachmentCount', label: t('attachmentCount') },
      { id: 'content', label: t('content') },
      { id: 'note', label: t('note') },
    ]
    const visible = activityHeadMeta.filter((c) => showCol(c.id))
    const csvRows = [visible.map((c) => csvEscape(c.label)).join(',')]
    for (const a of exportRows) {
      const values: Record<string, string> = {
        recordIdShort: a.id.slice(-8),
        activityTitle: a.title || '-',
        activityDate: new Date(a.eventDate).toLocaleDateString(dateLocale),
        category: categoryPath(a),
        reminderDays: String(a.reminderDays ?? '-'),
        activityVisibility: a.visibility === 'PRIVATE' ? t('privateActivity') : t('publicActivity'),
        role: a.user?.roleName || '-',
        attachmentCount: String(attachmentCountOf(a)),
        content: a.content || '-',
        note: a.note || '-',
      }
      csvRows.push(visible.map((c) => csvEscape(values[c.id] ?? '-')).join(','))
    }

    const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = exportLocale === 'en' ? 'activity-report.csv' : '事項列表報表.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const exportContractListPdf = async () => {
    const t = createTranslator(exportLocale)
    const dateLocale = exportLocale === 'en' ? 'en-HK' : 'zh-HK'
    const locale = exportLocale
    const orientation = effectiveOrientation
    const exportRows = sortedContracts

    if (exportRows.length === 0) {
      alert(t('noDataToExport'))
      return
    }

    const { doc, autoTable } = await createPdfDoc(orientation)
    const pageW = doc.internal.pageSize.getWidth()
    const marginX = 10

    doc.setFillColor(236, 242, 255)
    doc.rect(0, 0, pageW, 24, 'F')
    if (fontBase64) doc.setFont('NotoSansSC', 'bold')
    doc.setFontSize(16)
    doc.setTextColor(0, 122, 255)
    doc.text(t('contractListReport'), pageW / 2, 11, { align: 'center' })
    if (fontBase64) doc.setFont('NotoSansSC', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(90, 90, 100)
    doc.text(`${t('statisticsPeriod')}: ${timeRangeLabel()}  ·  ${exportRows.length} ${t('resultCount')}`, pageW / 2, 18, { align: 'center' })

    const contractHeadMeta = [
      { id: 'recordIdShort', label: t('recordIdShort') },
      { id: 'contractTitle', label: t('contractTitle') },
      { id: 'type', label: t('type') },
      { id: 'effectiveDate', label: t('effectiveDate') },
      { id: 'expiryDate', label: t('expiryDate') },
      { id: 'category', label: t('mainCategory') },
      { id: 'category:sub', label: t('subCategory') },
      { id: 'category:grand', label: t('grandCategory') },
      { id: 'pool', label: t('pool') },
      { id: 'amount', label: t('amount') },
      { id: 'role', label: t('role') },
      { id: 'attachmentCount', label: t('attachmentCount') },
      { id: 'content', label: t('content') },
      { id: 'note', label: t('note') },
    ]
    const visibleContractHead = contractHeadMeta.filter((c) => {
      if (c.id.startsWith('category')) return showCol('category')
      return showCol(c.id)
    })

    const tableData = exportRows.map((c) => {
      const map: Record<string, string> = {
        recordIdShort: c.id.slice(-8),
        contractTitle: c.title || '-',
        type: c.type === 'INCOME' ? t('income') : t('expense'),
        effectiveDate: new Date(c.effectiveDate).toLocaleDateString(dateLocale),
        expiryDate: new Date(c.expiryDate).toLocaleDateString(dateLocale),
        category: c.category?.name || '-',
        'category:sub': c.subCategory?.name || '-',
        'category:grand': c.thirdCategory?.name || '-',
        pool: c.pool?.name || '-',
        amount: formatCurrency(locale, c.amount),
        role: c.user?.roleName || '-',
        attachmentCount: String(attachmentCountOf(c)),
        content: c.content || '-',
        note: c.note || '-',
      }
      return visibleContractHead.map((col) => map[col.id])
    })

    autoTable(doc, {
      startY: 28,
      head: [visibleContractHead.map((c) => c.label)],
      body: tableData,
      styles: { font: pdfFont(), fontSize: orientation === 'portrait' ? 6.5 : 7, cellPadding: 1.4, overflow: 'linebreak' },
      headStyles: { fillColor: [0, 122, 255], textColor: 255, font: pdfFont(), fontSize: orientation === 'portrait' ? 6.5 : 7, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: marginX, right: marginX },
    })

    doc.save(locale === 'en' ? 'contract-report.pdf' : '合約列表報表.pdf')
  }

  const exportContractListCsv = () => {
    const t = createTranslator(exportLocale)
    const dateLocale = exportLocale === 'en' ? 'en-HK' : 'zh-HK'
    const locale = exportLocale
    const exportRows = sortedContracts

    if (exportRows.length === 0) {
      alert(t('noDataToExport'))
      return
    }

    const contractHeadMeta = [
      { id: 'recordIdShort', label: t('recordIdShort') },
      { id: 'contractTitle', label: t('contractTitle') },
      { id: 'type', label: t('type') },
      { id: 'effectiveDate', label: t('effectiveDate') },
      { id: 'expiryDate', label: t('expiryDate') },
      { id: 'category', label: t('categoryPath') },
      { id: 'pool', label: t('pool') },
      { id: 'amount', label: t('amount') },
      { id: 'role', label: t('role') },
      { id: 'attachmentCount', label: t('attachmentCount') },
      { id: 'content', label: t('content') },
      { id: 'note', label: t('note') },
    ]
    const visible = contractHeadMeta.filter((c) => showCol(c.id))
    const csvRows = [visible.map((c) => csvEscape(c.label)).join(',')]
    for (const c of exportRows) {
      const values: Record<string, string> = {
        recordIdShort: c.id.slice(-8),
        contractTitle: c.title || '-',
        type: c.type === 'INCOME' ? t('income') : t('expense'),
        effectiveDate: new Date(c.effectiveDate).toLocaleDateString(dateLocale),
        expiryDate: new Date(c.expiryDate).toLocaleDateString(dateLocale),
        category: categoryPath(c),
        pool: c.pool?.name || '-',
        amount: formatCurrency(locale, c.amount),
        role: c.user?.roleName || '-',
        attachmentCount: String(attachmentCountOf(c)),
        content: c.content || '-',
        note: c.note || '-',
      }
      csvRows.push(visible.map((col) => csvEscape(values[col.id] ?? '-')).join(','))
    }

    const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = exportLocale === 'en' ? 'contract-report.csv' : '合約列表報表.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const exportAccountingPdfs = async () => {
    const t = createTranslator(exportLocale)
    const dateLocale = exportLocale === 'en' ? 'en-HK' : 'zh-HK'
    const locale = exportLocale
    const orientation = effectiveOrientation
    const exportRows = sortedRecords

    if (exportRows.length === 0) {
      alert(t('noDataToExport'))
      return
    }

    setExporting(true)
    try {
      const JSZip = await loadJSZip()
      const zip = new JSZip()
      // Ensure attachments root exists even when some rows have no files
      const voucherFolderName = t('attachmentsFolder')
      zip.folder(voucherFolderName)

      const totalCount = exportRows.length
      let totalIncome = 0
      let totalExpense = 0
      exportRows.forEach(r => {
        const val = Math.abs(r.amount)
        if (r.type === 'INCOME') totalIncome += val
        else if (r.type === 'EXPENSE') totalExpense += val
      })
      const balance = totalIncome - totalExpense

      const categoryName = categoryId ? categories.find(c => c.id === categoryId)?.name || t('unknown') : t('all')
      const roleName = userId ? users.find(u => u.id === userId)?.roleName || t('unknown') : t('all')
      const poolName = poolId ? pools.find(p => p.id === poolId)?.name || t('unknown') : t('all')
      const noteKeywordLabel = noteKeyword.trim() || t('all')
      const genDate = new Date().toLocaleString(dateLocale)
      const pad = (n: number) => String(n).padStart(2, '0')
      const stamp = ymdStamp()

      type PreparedRow = {
        record: any
        voucherNo: string
        recordCode: string
        dateStr: string
        typeLabel: string
        amountAbs: number
        fileNames: string[]
        filePaths: string[]
      }

      const prepared: PreparedRow[] = []
      const sheetRows: string[][] = []

      const csvHeadMeta = [
        { id: '_voucherNo', label: t('voucherNo'), locked: true },
        { id: '_recordCode', label: t('recordCode'), locked: true },
        { id: 'date', label: t('date') },
        { id: 'type', label: t('type') },
        { id: 'category', label: t('mainCategory') },
        { id: 'category:sub', label: t('subCategory') },
        { id: 'category:grand', label: t('grandCategory') },
        { id: 'pool', label: t('pool') },
        { id: 'role', label: t('role') },
        { id: 'amount', label: t('amount') },
        { id: 'content', label: t('content') },
        { id: 'note', label: t('note') },
        { id: 'status', label: t('status') },
        { id: 'recordIdShort', label: t('recordId'), locked: true },
        { id: '_voucherFile', label: t('voucherFile'), locked: true },
      ]
      const csvVisible = csvHeadMeta.filter((c) => {
        if (c.locked) return true
        if (c.id.startsWith('category')) return showCol('category')
        return showCol(c.id)
      })
      const sheetHeaders = csvVisible.map((c) => c.label)

      const buildSheetRow = (values: Record<string, string>) =>
        csvVisible.map((c) => values[c.id] ?? '-')

      for (let i = 0; i < totalCount; i++) {
        const r = exportRows[i]
        const dateObj = new Date(r.date)
        const dateStr = dateObj.toLocaleDateString(dateLocale)
        const isoDay = `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}`
        const typeLabel = r.type === 'INCOME' ? t('income') : t('expense')
        const typeCode = r.type === 'INCOME' ? 'IN' : 'EX'
        const amountAbs = Math.abs(Number(r.amount) || 0)
        const catLeaf = r.thirdCategory?.name || r.subCategory?.name || r.category?.name || 'na'
        const urls = collectAttachmentUrls(r)

        const packed = packRecordAttachments({
          zip,
          attachmentsFolder: voucherFolderName,
          recordIndex: i + 1,
          recordId: String(r.id),
          urls,
          hint: {
            dateIso: isoDay,
            typeCode,
            categoryPart: catLeaf,
            amountAbs,
          },
        })

        const baseValues: Record<string, string> = {
          _voucherNo: packed.voucherNo,
          _recordCode: packed.recordCode,
          date: dateStr,
          type: typeLabel,
          category: r.category?.name || '-',
          'category:sub': r.subCategory?.name || '-',
          'category:grand': r.thirdCategory?.name || '-',
          pool: r.pool?.name || '-',
          role: r.user?.roleName || '-',
          amount: amountAbs.toFixed(2),
          content: r.content || '-',
          note: r.note || '-',
          status: recordStatusLabel(t, r.status),
          recordIdShort: r.id,
        }

        if (packed.filePaths.length === 0) {
          sheetRows.push(buildSheetRow({ ...baseValues, _voucherFile: t('noVoucher') }))
        } else {
          packed.filePaths.forEach((path) => {
            sheetRows.push(buildSheetRow({ ...baseValues, _voucherFile: path }))
          })
        }

        prepared.push({
          record: r,
          voucherNo: packed.voucherNo,
          recordCode: packed.recordCode,
          dateStr,
          typeLabel,
          amountAbs,
          fileNames: packed.fileNames,
          filePaths: packed.filePaths,
        })
      }

      zip.file(t('voucherIndexCsv'), buildCsv(sheetHeaders, sheetRows))
      const xlsxBytes = await buildSimpleXlsx(JSZip, t('accountingLedgerTitle'), sheetHeaders, sheetRows)
      zip.file(t('voucherIndexXlsx'), xlsxBytes)

      // —— PDF: formal accounting pack ——
      const { doc, autoTable } = await createPdfDoc('portrait')
      const pageW = doc.internal.pageSize.getWidth()
      const ink: [number, number, number] = [28, 35, 45]
      const muted: [number, number, number] = [100, 110, 120]
      const line: [number, number, number] = [210, 215, 220]
      const accent: [number, number, number] = [30, 58, 95]
      const mx = 16

      // Cover header band
      doc.setFillColor(accent[0], accent[1], accent[2])
      doc.rect(0, 0, pageW, 36, 'F')
      if (fontBase64) doc.setFont('NotoSansSC', 'bold')
      doc.setFontSize(18)
      doc.setTextColor(255, 255, 255)
      doc.text(t('accountingPackTitle'), mx, 16)
      if (fontBase64) doc.setFont('NotoSansSC', 'normal')
      doc.setFontSize(10)
      doc.text(t('preparedForAccountant'), mx, 26)

      doc.setTextColor(ink[0], ink[1], ink[2])
      doc.setFontSize(11)
      if (fontBase64) doc.setFont('NotoSansSC', 'bold')
      doc.text(`${t('statisticsPeriod')}`, mx, 50)
      if (fontBase64) doc.setFont('NotoSansSC', 'normal')
      doc.text(timeRangeLabel(), mx + 40, 50)
      doc.setTextColor(muted[0], muted[1], muted[2])
      doc.setFontSize(9)
      doc.text(`${t('generated')}: ${genDate}`, mx, 58)
      doc.text(t('currencyUnit'), mx + 110, 58)

      // KPI boxes
      const boxY = 68
      const boxH = 28
      const gap = 4
      const boxW = (pageW - mx * 2 - gap * 3) / 4
      const kpis = [
        { label: t('totalTransactions'), value: String(totalCount), color: ink },
        { label: t('totalIncome'), value: totalIncome.toFixed(2), color: [34, 120, 80] as [number, number, number] },
        { label: t('totalExpense'), value: totalExpense.toFixed(2), color: [170, 50, 45] as [number, number, number] },
        { label: t('balance'), value: `${balance >= 0 ? '+' : ''}${balance.toFixed(2)}`, color: ink },
      ]
      kpis.forEach((kpi, idx) => {
        const x = mx + idx * (boxW + gap)
        doc.setDrawColor(line[0], line[1], line[2])
        doc.setFillColor(248, 249, 251)
        doc.roundedRect(x, boxY, boxW, boxH, 1.5, 1.5, 'FD')
        doc.setFontSize(8)
        doc.setTextColor(muted[0], muted[1], muted[2])
        if (fontBase64) doc.setFont('NotoSansSC', 'normal')
        doc.text(kpi.label, x + 4, boxY + 9)
        if (fontBase64) doc.setFont('NotoSansSC', 'bold')
        doc.setFontSize(11)
        doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2])
        doc.text(kpi.value, x + 4, boxY + 21)
      })

      // Filters
      let y = 110
      if (fontBase64) doc.setFont('NotoSansSC', 'bold')
      doc.setFontSize(11)
      doc.setTextColor(ink[0], ink[1], ink[2])
      doc.text(t('filterSummary'), mx, y)
      y += 7
      if (fontBase64) doc.setFont('NotoSansSC', 'normal')
      doc.setFontSize(9)
      doc.setTextColor(muted[0], muted[1], muted[2])
      const typeName =
        recordType === 'INCOME' ? t('income') : recordType === 'EXPENSE' ? t('expense') : t('all')
      const filterLines = [
        `${t('type')}: ${typeName}`,
        `${t('category')}: ${categoryName}`,
        `${t('pool')}: ${poolName}`,
        `${t('role')}: ${roleName}`,
        `${t('reportNoteSearch')}: ${noteKeywordLabel}`,
        `${t('status')}: ${
          status === 'ALL'
            ? t('all')
            : status === 'PENDING'
              ? t('pendingApproval')
              : status === 'PENDING_PAYMENT'
                ? t('pendingPayment')
                : t('approvedStored')
        }`,
      ]
      filterLines.forEach((lineText) => {
        doc.text(lineText, mx, y)
        y += 5.5
      })

      y += 6
      if (fontBase64) doc.setFont('NotoSansSC', 'bold')
      doc.setFontSize(11)
      doc.setTextColor(ink[0], ink[1], ink[2])
      doc.text(t('packContents'), mx, y)
      y += 7
      if (fontBase64) doc.setFont('NotoSansSC', 'normal')
      doc.setFontSize(9)
      doc.setTextColor(muted[0], muted[1], muted[2])
      ;[t('packContentPdf'), t('packContentVouchers'), t('packContentCsv'), t('packContentXlsx')].forEach((lineText) => {
        const wrapped = doc.splitTextToSize(`• ${lineText}`, pageW - mx * 2)
        doc.text(wrapped, mx, y)
        y += wrapped.length * 5 + 2
      })

      // Category expense table
      const categoryStats: Record<string, number> = {}
      exportRows.filter(r => r.type === 'EXPENSE').forEach(r => {
        const catName = r.category?.name || t('uncategorized')
        categoryStats[catName] = (categoryStats[catName] || 0) + Math.abs(r.amount)
      })
      const catRows = Object.entries(categoryStats)
        .sort((a, b) => b[1] - a[1])
        .map(([name, amount]) => {
          const pct = totalExpense > 0 ? ((amount / totalExpense) * 100).toFixed(1) + '%' : '0%'
          return [name, amount.toFixed(2), pct]
        })

      if (catRows.length > 0) {
        y += 4
        if (fontBase64) doc.setFont('NotoSansSC', 'bold')
        doc.setFontSize(11)
        doc.setTextColor(ink[0], ink[1], ink[2])
        doc.text(t('categoryExpenseStats'), mx, y)
        autoTable(doc, {
          startY: y + 4,
          head: [[t('mainCategory'), t('amount'), '%']],
          body: catRows,
          styles: { font: pdfFont(), fontSize: 9, cellPadding: 2, textColor: ink },
          headStyles: { fillColor: accent, textColor: 255, font: pdfFont(), fontStyle: 'bold' },
          alternateRowStyles: { fillColor: [248, 249, 251] },
          margin: { left: mx, right: mx },
          columnStyles: {
            0: { cellWidth: 90 },
            1: { cellWidth: 45, halign: 'right' },
            2: { cellWidth: 25, halign: 'right' },
          },
        })
      }

      // Detail ledger page (orientation follows user preference / auto rule)
      doc.addPage('a4', orientation)
      const landW = doc.internal.pageSize.getWidth()
      doc.setFillColor(accent[0], accent[1], accent[2])
      doc.rect(0, 0, landW, 18, 'F')
      if (fontBase64) doc.setFont('NotoSansSC', 'bold')
      doc.setFontSize(13)
      doc.setTextColor(255, 255, 255)
      doc.text(t('accountingLedgerTitle'), 12, 12)
      if (fontBase64) doc.setFont('NotoSansSC', 'normal')
      doc.setFontSize(8)
      doc.text(`${t('statisticsPeriod')}: ${timeRangeLabel()}  ·  ${totalCount} ${t('resultCount')}`, landW - 12, 12, { align: 'right' })

      const ledgerHeadMeta = [
        { id: '_voucherNo', label: t('voucherNo'), locked: true },
        { id: '_recordCode', label: t('recordCode'), locked: true },
        { id: 'date', label: t('date') },
        { id: 'type', label: t('type') },
        { id: 'category', label: t('mainCategory') },
        { id: 'category:sub', label: t('subCategory') },
        { id: 'category:grand', label: t('grandCategory') },
        { id: 'pool', label: t('pool') },
        { id: 'role', label: t('role') },
        { id: 'amount', label: t('amount') },
        { id: 'content', label: t('content') },
        { id: 'note', label: t('note') },
        { id: '_voucherFile', label: t('voucherFile'), locked: true },
      ]
      const ledgerVisible = ledgerHeadMeta.filter((c) => {
        if (c.locked) return true
        if (c.id.startsWith('category')) return showCol('category')
        return showCol(c.id)
      })

      const ledgerBody = prepared.map((row) => {
        const r = row.record
        const map: Record<string, string> = {
          _voucherNo: row.voucherNo,
          _recordCode: row.recordCode,
          date: row.dateStr,
          type: row.typeLabel,
          category: r.category?.name || '-',
          'category:sub': r.subCategory?.name || '-',
          'category:grand': r.thirdCategory?.name || '-',
          pool: r.pool?.name || '-',
          role: r.user?.roleName || '-',
          amount: formatCurrency(locale, r.amount),
          content: r.content || '-',
          note: r.note || '-',
          _voucherFile: row.filePaths.length > 0 ? row.filePaths.join('; ') : t('noVoucher'),
        }
        return ledgerVisible.map((c) => map[c.id])
      })

      autoTable(doc, {
        startY: 24,
        head: [ledgerVisible.map((c) => c.label)],
        body: ledgerBody,
        styles: {
          font: pdfFont(),
          fontSize: orientation === 'portrait' ? 6.5 : 7,
          cellPadding: 1.3,
          overflow: 'linebreak',
          valign: 'middle',
          textColor: ink,
        },
        headStyles: {
          fillColor: accent,
          textColor: 255,
          font: pdfFont(),
          fontSize: orientation === 'portrait' ? 6.5 : 7,
          fontStyle: 'bold',
        },
        alternateRowStyles: { fillColor: [248, 249, 251] },
        margin: { left: 10, right: 10 },
      })

      // Page footers
      const pageCount = doc.getNumberOfPages()
      for (let p = 1; p <= pageCount; p++) {
        doc.setPage(p)
        const w = doc.internal.pageSize.getWidth()
        const h = doc.internal.pageSize.getHeight()
        doc.setDrawColor(line[0], line[1], line[2])
        doc.line(10, h - 10, w - 10, h - 10)
        doc.setFontSize(7)
        doc.setTextColor(muted[0], muted[1], muted[2])
        if (fontBase64) doc.setFont('NotoSansSC', 'normal')
        doc.text(t('accountingPackTitle'), 10, h - 5)
        doc.text(`${p} / ${pageCount}`, w - 10, h - 5, { align: 'right' })
      }

      const pdfName = locale === 'en' ? `01_Accounting_Pack_${stamp}.pdf` : `01_會計結算報表_${stamp}.pdf`
      zip.file(pdfName, doc.output('blob'))

      const zipContent = await zip.generateAsync({ type: 'blob' })
      downloadBlob(
        zipContent,
        locale === 'en' ? `Accounting_Pack_${stamp}.zip` : `會計結算包_${stamp}.zip`
      )
    } catch (err) {
      console.error(err)
      alert(t('zipExportFailed'))
    } finally {
      setExporting(false)
    }
  }

  /** Spreadsheet + attachments only (no PDF). Same filters / column visibility as the accounting pack. */
  const exportLedgerDataZip = async () => {
    const t = createTranslator(exportLocale)
    const dateLocale = exportLocale === 'en' ? 'en-HK' : 'zh-HK'
    const locale = exportLocale
    const exportRows = sortedRecords

    if (exportRows.length === 0) {
      alert(t('noDataToExport'))
      return
    }

    setExporting(true)
    try {
      const JSZip = await loadJSZip()
      const zip = new JSZip()
      const voucherFolderName = t('attachmentsFolder')
      zip.folder(voucherFolderName)

      const pad = (n: number) => String(n).padStart(2, '0')
      const stamp = ymdStamp()
      const sheetRows: string[][] = []

      const csvHeadMeta = [
        { id: '_voucherNo', label: t('voucherNo'), locked: true },
        { id: '_recordCode', label: t('recordCode'), locked: true },
        { id: 'date', label: t('date') },
        { id: 'type', label: t('type') },
        { id: 'category', label: t('mainCategory') },
        { id: 'category:sub', label: t('subCategory') },
        { id: 'category:grand', label: t('grandCategory') },
        { id: 'pool', label: t('pool') },
        { id: 'role', label: t('role') },
        { id: 'amount', label: t('amount') },
        { id: 'content', label: t('content') },
        { id: 'note', label: t('note') },
        { id: 'status', label: t('status') },
        { id: 'recordIdShort', label: t('recordId'), locked: true },
        { id: '_voucherFile', label: t('voucherFile'), locked: true },
      ]
      const csvVisible = csvHeadMeta.filter((c) => {
        if (c.locked) return true
        if (c.id.startsWith('category')) return showCol('category')
        return showCol(c.id)
      })
      const sheetHeaders = csvVisible.map((c) => c.label)
      const buildSheetRow = (values: Record<string, string>) =>
        csvVisible.map((c) => values[c.id] ?? '-')

      for (let i = 0; i < exportRows.length; i++) {
        const r = exportRows[i]
        const dateObj = new Date(r.date)
        const dateStr = dateObj.toLocaleDateString(dateLocale)
        const isoDay = `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}`
        const typeLabel = r.type === 'INCOME' ? t('income') : t('expense')
        const typeCode = r.type === 'INCOME' ? 'IN' : 'EX'
        const amountAbs = Math.abs(Number(r.amount) || 0)
        const catLeaf = r.thirdCategory?.name || r.subCategory?.name || r.category?.name || 'na'
        const urls = collectAttachmentUrls(r)
        const packed = packRecordAttachments({
          zip,
          attachmentsFolder: voucherFolderName,
          recordIndex: i + 1,
          recordId: String(r.id),
          urls,
          hint: {
            dateIso: isoDay,
            typeCode,
            categoryPart: catLeaf,
            amountAbs,
          },
        })

        const baseValues: Record<string, string> = {
          _voucherNo: packed.voucherNo,
          _recordCode: packed.recordCode,
          date: dateStr,
          type: typeLabel,
          category: r.category?.name || '-',
          'category:sub': r.subCategory?.name || '-',
          'category:grand': r.thirdCategory?.name || '-',
          pool: r.pool?.name || '-',
          role: r.user?.roleName || '-',
          amount: amountAbs.toFixed(2),
          content: r.content || '-',
          note: r.note || '-',
          status: recordStatusLabel(t, r.status),
          recordIdShort: r.id,
        }

        if (packed.filePaths.length === 0) {
          sheetRows.push(buildSheetRow({ ...baseValues, _voucherFile: t('noVoucher') }))
        } else {
          packed.filePaths.forEach((path) => {
            sheetRows.push(buildSheetRow({ ...baseValues, _voucherFile: path }))
          })
        }
      }

      zip.file(t('voucherIndexCsv'), buildCsv(sheetHeaders, sheetRows))
      zip.file(
        t('voucherIndexXlsx'),
        await buildSimpleXlsx(JSZip, t('accountingLedgerTitle'), sheetHeaders, sheetRows)
      )

      const zipContent = await zip.generateAsync({ type: 'blob' })
      downloadBlob(
        zipContent,
        locale === 'en' ? `Ledger_Export_${stamp}.zip` : `公帳匯出_${stamp}.zip`
      )
    } catch (err) {
      console.error(err)
      alert(t('zipExportFailed'))
    } finally {
      setExporting(false)
    }
  }

  const inputClass = 'w-full border border-transparent bg-white/80 rounded-xl px-3 py-2.5 text-sm focus:bg-white focus:ring-2 focus:ring-[#007AFF]/25 focus:border-[#007AFF]/40 outline-none transition-all text-gray-900 shadow-sm'
  const tabClass = (active: boolean) =>
    `flex-1 min-w-[7rem] rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
      active
        ? 'bg-white text-[#007AFF] shadow-sm ring-1 ring-black/5'
        : 'text-gray-500 hover:text-gray-800 hover:bg-white/50'
    }`

  const hintText =
    reportTab === 'records'
      ? t('reportRecordsHint')
      : reportTab === 'activities'
        ? t('reportActivitiesHint')
        : t('reportContractsHint')

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-white/60 bg-gradient-to-br from-[#EEF4FF] via-white to-[#F7F8FA] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#007AFF]/80">{t('report')}</p>
            <h2 className="mt-1 text-xl font-bold text-gray-900">{t('financeReportExport')}</h2>
            <p className="mt-1.5 max-w-2xl text-sm text-gray-500">{hintText}</p>
          </div>
          {activeCount > 0 && (
            <div className="inline-flex items-center gap-2 rounded-full bg-[#007AFF]/10 px-3 py-1.5 text-xs font-semibold text-[#007AFF]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#007AFF]" />
              {activeCount} {t('resultCount')}
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-wrap gap-1 rounded-2xl bg-black/[0.04] p-1">
          <button type="button" className={tabClass(reportTab === 'records')} onClick={() => setReportTab('records')}>
            {t('reportTabRecords')}
          </button>
          <button type="button" className={tabClass(reportTab === 'activities')} onClick={() => setReportTab('activities')}>
            {t('reportTabActivities')}
          </button>
          <button type="button" className={tabClass(reportTab === 'contracts')} onClick={() => setReportTab('contracts')}>
            {t('reportTabContracts')}
          </button>
        </div>
      </div>

      <div className="rounded-3xl border border-gray-100 bg-white p-5 sm:p-6 shadow-sm">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-5">
          <div>
            <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('startDate')}</label>
            <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('endDate')}</label>
            <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">
              {reportTab === 'records' ? t('reportNoteSearch') : t('reportKeywordSearch')}
            </label>
            <input
              type="text"
              value={noteKeyword}
              onChange={e => setNoteKeyword(e.target.value)}
              placeholder={
                reportTab === 'records'
                  ? t('reportNoteSearchPlaceholder')
                  : t('reportKeywordPlaceholder')
              }
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('role')}</label>
            <select value={userId} onChange={e => setUserId(e.target.value)} className={inputClass}>
              <option value="">{t('all')}</option>
              {users.map(u => (
                <option key={u.id} value={u.id}>{u.roleName}</option>
              ))}
            </select>
          </div>

          {reportTab === 'records' && (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('recordTypeFilter')}</label>
                <select
                  value={recordType}
                  onChange={e => setRecordType(e.target.value as 'ALL' | 'INCOME' | 'EXPENSE')}
                  className={inputClass}
                >
                  <option value="ALL">{t('all')}</option>
                  <option value="INCOME">{t('income')}</option>
                  <option value="EXPENSE">{t('expense')}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('mainCategory')}</label>
                <select
                  value={categoryId}
                  onChange={e => {
                    setCategoryId(e.target.value)
                    setSubCategoryId('')
                    setThirdCategoryId('')
                  }}
                  className={inputClass}
                >
                  <option value="">{t('all')}</option>
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('subCategory')}</label>
                <select value={subCategoryId} onChange={e => { setSubCategoryId(e.target.value); setThirdCategoryId('') }} className={inputClass} disabled={!currentCategory?.children?.length}>
                  <option value="">{t('all')}</option>
                  {currentCategory?.children?.map((sub: any) => (
                    <option key={sub.id} value={sub.id}>{sub.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('grandCategory')}</label>
                <select value={thirdCategoryId} onChange={e => setThirdCategoryId(e.target.value)} className={inputClass} disabled={!currentSubCategory?.children?.length}>
                  <option value="">{t('all')}</option>
                  {currentSubCategory?.children?.map((third: any) => (
                    <option key={third.id} value={third.id}>{third.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('pool')}</label>
                <select value={poolId} onChange={e => setPoolId(e.target.value)} className={inputClass}>
                  <option value="">{t('all')}</option>
                  {pools.map((pool: any) => (
                    <option key={pool.id} value={pool.id}>{pool.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('status')}</label>
                <select value={status} onChange={e => setStatus(e.target.value as 'APPROVED' | 'PENDING' | 'PENDING_PAYMENT' | 'ALL')} className={inputClass}>
                  <option value="APPROVED">{t('approvedStored')}</option>
                  <option value="PENDING">{t('pendingApproval')}</option>
                  <option value="PENDING_PAYMENT">{t('pendingPayment')}</option>
                  <option value="ALL">{t('all')}</option>
                </select>
              </div>
            </>
          )}

          {reportTab === 'activities' && (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('activityVisibility')}</label>
                <select value={activityVisibility} onChange={e => setActivityVisibility(e.target.value as 'ALL' | 'PUBLIC' | 'PRIVATE')} className={inputClass}>
                  <option value="ALL">{t('all')}</option>
                  <option value="PUBLIC">{t('publicActivity')}</option>
                  <option value="PRIVATE">{t('privateActivity')}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('mainCategory')}</label>
                <select value={categoryId} onChange={e => setCategoryId(e.target.value)} className={inputClass}>
                  <option value="">{t('all')}</option>
                  <option value="__none__">{t('uncategorized')}</option>
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </>
          )}

          {reportTab === 'contracts' && (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('type')}</label>
                <select value={contractType} onChange={e => setContractType(e.target.value as 'ALL' | 'INCOME' | 'EXPENSE')} className={inputClass}>
                  <option value="ALL">{t('all')}</option>
                  <option value="INCOME">{t('income')}</option>
                  <option value="EXPENSE">{t('expense')}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('mainCategory')}</label>
                <select value={categoryId} onChange={e => setCategoryId(e.target.value)} className={inputClass}>
                  <option value="">{t('all')}</option>
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('pool')}</label>
                <select value={poolId} onChange={e => setPoolId(e.target.value)} className={inputClass}>
                  <option value="">{t('all')}</option>
                  {pools.map((pool: any) => (
                    <option key={pool.id} value={pool.id}>{pool.name}</option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>

        <div className="mb-4 rounded-2xl border border-[#007AFF]/15 bg-[#007AFF]/5 px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <label className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wider">{t('exportLanguage')}</label>
            <p className="text-xs text-gray-500 mt-0.5">{t('exportLanguageHint')}</p>
          </div>
          <div className="inline-flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-black/5">
            <button
              type="button"
              onClick={() => setExportLocale('zh-HK')}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                exportLocale === 'zh-HK' ? 'bg-[#007AFF] text-white' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              {t('traditionalChinese')}
            </button>
            <button
              type="button"
              onClick={() => setExportLocale('en')}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                exportLocale === 'en' ? 'bg-[#007AFF] text-white' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              {t('english')}
            </button>
          </div>
        </div>

        <div className="mb-4 rounded-2xl border border-gray-200 bg-white px-4 py-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wider">{t('reportDisplayColumns')}</label>
              <p className="mt-0.5 text-xs text-gray-500">{t('reportDisplayColumnsHint')}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setColumnsPanelOpen((open) => !open)}
                className="rounded-xl bg-[#F2F2F7] px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-200"
              >
                {columnsPanelOpen ? t('close') : t('reportDisplayColumns')}
                <span className="ml-2 text-xs font-medium text-gray-400">
                  ({visibleColumnIds.length}/{columnDefs.length})
                </span>
              </button>
              <button
                type="button"
                onClick={selectAllColumns}
                className="rounded-xl px-3 py-2 text-sm font-semibold text-[#007AFF] hover:bg-[#007AFF]/10"
              >
                {t('reportSelectAllColumns')}
              </button>
              <button
                type="button"
                onClick={resetColumns}
                className="rounded-xl px-3 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100"
              >
                {t('reportResetColumns')}
              </button>
            </div>
          </div>
          {columnsPanelOpen && (
            <div className="mt-3 border-t border-gray-100 pt-3">
              <p className="mb-2 text-xs text-gray-400">{t('reportColumnsApplyHint')}</p>
              <div className="flex flex-wrap gap-2">
                {columnDefs.map((col) => {
                  const checked = showCol(col.id)
                  return (
                    <label
                      key={col.id}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium ${
                        checked
                          ? 'border-[#007AFF] bg-[#007AFF]/10 text-[#007AFF]'
                          : 'border-gray-200 bg-gray-50 text-gray-500'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="accent-[#007AFF]"
                        checked={checked}
                        onChange={() => toggleColumn(col.id)}
                      />
                      {t(col.labelKey as any)}
                    </label>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        <div className="mb-4 rounded-2xl border border-gray-200 bg-white px-4 py-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wider">{t('reportSortBy')}</label>
              <p className="mt-0.5 mb-2 text-xs text-gray-500">{t('reportSortByHint')}</p>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ReportSortKey)}
                className={inputClass}
              >
                <option value="date">{t('reportSortDate')}</option>
                {(reportTab === 'records' || reportTab === 'contracts') && (
                  <option value="type">{t('type')}</option>
                )}
                <option value="category">{t('category')}</option>
                {reportTab === 'records' && <option value="status">{t('status')}</option>}
                {(reportTab === 'records' || reportTab === 'contracts') && (
                  <option value="pool">{t('pool')}</option>
                )}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wider">{t('reportSortDir')}</label>
              <p className="mt-0.5 mb-2 text-xs text-gray-500">&nbsp;</p>
              <select
                value={sortDir}
                onChange={(e) => setSortDir(e.target.value as ReportSortDir)}
                className={inputClass}
              >
                <option value="asc">{t('reportSortAsc')}</option>
                <option value="desc">{t('reportSortDesc')}</option>
              </select>
            </div>
          </div>
        </div>

        <div className="mb-4 rounded-2xl border border-[#34C759]/20 bg-[#34C759]/5 px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <label className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wider">{t('reportPageLayout')}</label>
            <p className="text-xs text-gray-500 mt-0.5">{t('reportPageLayoutHint')}</p>
            <p className="text-xs text-gray-600 mt-1 font-medium">
              {t('reportOrientationResolved')}：
              {effectiveOrientation === 'landscape' ? t('reportOrientationLandscape') : t('reportOrientationPortrait')}
              {pageOrientationPref === 'auto'
                ? `（${t('reportOrientationAuto')} · ${visibleColumnIds.length}/${LANDSCAPE_COLUMN_THRESHOLD}）`
                : ''}
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-black/5">
            {(
              [
                ['auto', t('reportOrientationAuto')],
                ['portrait', t('reportOrientationPortrait')],
                ['landscape', t('reportOrientationLandscape')],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setOrientationPreference(value)}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                  pageOrientationPref === value ? 'bg-[#34C759] text-white' : 'text-gray-600 hover:bg-gray-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 mb-6">
          <button
            onClick={handleSearch}
            disabled={loading}
            className="px-5 py-2.5 bg-[#007AFF] text-white rounded-xl text-sm font-semibold hover:bg-[#0066CC] transition-colors shadow-sm disabled:opacity-50"
          >
            {loading ? t('queryLoading') : t('queryResults')}
          </button>

          {reportTab === 'records' && (
            <>
              <button
                onClick={exportListPdf}
                disabled={loading || exporting || records.length === 0}
                className="px-5 py-2.5 bg-[#34C759] text-white rounded-xl text-sm font-semibold hover:bg-[#2EB850] transition-colors shadow-sm disabled:opacity-50"
              >
                {t('exportListPdf')}
              </button>
              <button
                onClick={exportAccountingPdfs}
                disabled={loading || exporting || records.length === 0}
                className="px-5 py-2.5 bg-[#5856D6] text-white rounded-xl text-sm font-semibold hover:bg-[#4B49B8] transition-colors shadow-sm disabled:opacity-50"
              >
                {exporting ? t('exporting') : t('exportAccountingZip')}
              </button>
              <button
                onClick={exportLedgerDataZip}
                disabled={loading || exporting || records.length === 0}
                className="px-5 py-2.5 bg-[#AF52DE] text-white rounded-xl text-sm font-semibold hover:bg-[#9A45C7] transition-colors shadow-sm disabled:opacity-50"
              >
                {exporting ? t('exporting') : t('exportLedgerDataZip')}
              </button>
            </>
          )}

          {reportTab === 'activities' && (
            <>
              <button
                onClick={exportActivityListPdf}
                disabled={loading || activities.length === 0}
                className="px-5 py-2.5 bg-[#34C759] text-white rounded-xl text-sm font-semibold hover:bg-[#2EB850] transition-colors shadow-sm disabled:opacity-50"
              >
                {t('exportActivityListPdf')}
              </button>
              <button
                onClick={exportActivityListCsv}
                disabled={loading || activities.length === 0}
                className="px-5 py-2.5 bg-[#5856D6] text-white rounded-xl text-sm font-semibold hover:bg-[#4B49B8] transition-colors shadow-sm disabled:opacity-50"
              >
                {t('exportActivityListCsv')}
              </button>
            </>
          )}

          {reportTab === 'contracts' && (
            <>
              <button
                onClick={exportContractListPdf}
                disabled={loading || contracts.length === 0}
                className="px-5 py-2.5 bg-[#34C759] text-white rounded-xl text-sm font-semibold hover:bg-[#2EB850] transition-colors shadow-sm disabled:opacity-50"
              >
                {t('exportContractListPdf')}
              </button>
              <button
                onClick={exportContractListCsv}
                disabled={loading || contracts.length === 0}
                className="px-5 py-2.5 bg-[#5856D6] text-white rounded-xl text-sm font-semibold hover:bg-[#4B49B8] transition-colors shadow-sm disabled:opacity-50"
              >
                {t('exportContractListCsv')}
              </button>
            </>
          )}
        </div>

        {reportTab === 'records' && (
          <div className="rounded-2xl border border-gray-100 overflow-hidden bg-[#FAFBFC]">
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm text-gray-700">
                <thead className="bg-white text-[11px] text-gray-500 uppercase tracking-wider border-b border-gray-100">
                  <tr>
                    {showCol('recordIdShort') && <th className="px-4 py-3 font-semibold">{t('recordIdShort')}</th>}
                    {showCol('date') && <th className="px-4 py-3 font-semibold">{t('date')}</th>}
                    {showCol('type') && <th className="px-4 py-3 font-semibold">{t('type')}</th>}
                    {showCol('category') && <th className="px-4 py-3 font-semibold">{t('categoryPath')}</th>}
                    {showCol('role') && <th className="px-4 py-3 font-semibold">{t('role')}</th>}
                    {showCol('pool') && <th className="px-4 py-3 font-semibold">{t('pool')}</th>}
                    {showCol('amount') && <th className="px-4 py-3 font-semibold">{t('amount')}</th>}
                    {showCol('content') && <th className="px-4 py-3 font-semibold">{t('content')}</th>}
                    {showCol('attachmentCount') && <th className="px-4 py-3 font-semibold">{t('attachmentCount')}</th>}
                    {showCol('note') && <th className="px-4 py-3 font-semibold">{t('note')}</th>}
                    {showCol('status') && <th className="px-4 py-3 font-semibold">{t('status')}</th>}
                    <th className="px-4 py-3 font-semibold">{t('modify')}</th>
                    <th className="px-4 py-3 font-semibold">{t('detail')}</th>
                    <th className="px-4 py-3 font-semibold">{t('delete')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white">
                  {records.length === 0 ? (
                    <tr>
                      <td colSpan={visibleColumnIds.length + 3} className="p-8 text-center text-gray-400 font-medium">{t('noDataTrySearch')}</td>
                    </tr>
                  ) : (
                    sortedRecords.map(record => (
                      <tr key={record.id} className="hover:bg-[#F8FAFF] transition-colors">
                        {showCol('recordIdShort') && (
                          <td className="px-4 py-3 font-mono text-xs text-gray-500">{record.id.slice(-8)}</td>
                        )}
                        {showCol('date') && (
                          <td className="px-4 py-3 font-medium whitespace-nowrap">{new Date(record.date).toLocaleDateString(dateLocale)}</td>
                        )}
                        {showCol('type') && (
                          <td className="px-4 py-3">
                            <span className={`px-2 py-1 rounded-md text-xs font-semibold ${
                              record.type === 'INCOME' ? 'bg-[#007AFF]/10 text-[#007AFF]' : 'bg-[#FF3B30]/10 text-[#FF3B30]'
                            }`}>
                              {record.type === 'INCOME' ? t('income') : t('expense')}
                            </span>
                          </td>
                        )}
                        {showCol('category') && (
                          <td className="px-4 py-3 max-w-[220px]">{categoryPath(record)}</td>
                        )}
                        {showCol('role') && (
                          <td className="px-4 py-3">{record.user?.roleName || '-'}</td>
                        )}
                        {showCol('pool') && (
                          <td className="px-4 py-3">{record.pool?.name || '-'}</td>
                        )}
                        {showCol('amount') && (
                          <td className={`px-4 py-3 font-bold whitespace-nowrap ${record.type === 'INCOME' ? 'text-[#007AFF]' : 'text-[#FF3B30]'}`}>
                            {formatCurrency(locale, record.amount)}
                          </td>
                        )}
                        {showCol('content') && (
                          <td className="px-4 py-3 max-w-[140px] truncate text-gray-500" title={record.content || ''}>{record.content || '-'}</td>
                        )}
                        {showCol('attachmentCount') && (
                          <td className="px-4 py-3 text-center">{attachmentCountOf(record)}</td>
                        )}
                        {showCol('note') && (
                          <td className="px-4 py-3 max-w-[160px] truncate text-gray-500" title={record.note || ''}>{record.note || '-'}</td>
                        )}
                        {showCol('status') && (
                          <td className="px-4 py-3">
                            <span className={`text-xs font-semibold px-2 py-1 rounded-md ${recordStatusClass(record.status)}`}>
                              {recordStatusLabel(t, record.status)}
                            </span>
                          </td>
                        )}
                        <td className="px-4 py-3">
                          {!record.isReviewing ? (
                            <button onClick={() => handleEditClick(record)} className="text-[#007AFF] hover:underline font-medium text-sm">{t('modify')}</button>
                          ) : (
                            <span className="text-xs text-[#FF9500] font-medium">{t('modifyPending')}</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <button onClick={() => setSelectedRecord(record)} className="text-[#007AFF] hover:underline font-medium text-sm">{t('detail')}</button>
                        </td>
                        <td className="px-4 py-3">
                          <button onClick={() => handleDeleteRecord(record.id)} className="text-[#FF3B30] hover:underline font-medium text-sm">{t('delete')}</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-gray-100 bg-white">
              {records.length === 0 ? (
                <div className="p-8 text-center text-gray-400 font-medium">{t('noDataTrySearch')}</div>
              ) : (
                sortedRecords.map(record => (
                  <div key={record.id} className="p-4 space-y-2">
                    <div className="flex justify-between items-center">
                      <div className="flex items-center gap-2">
                        {showCol('date') && (
                          <span className="font-semibold text-gray-900 text-sm">{new Date(record.date).toLocaleDateString(dateLocale)}</span>
                        )}
                        {showCol('type') && (
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            record.type === 'INCOME' ? 'bg-[#007AFF]/10 text-[#007AFF]' : 'bg-[#FF3B30]/10 text-[#FF3B30]'
                          }`}>
                            {record.type === 'INCOME' ? t('income') : t('expense')}
                          </span>
                        )}
                      </div>
                      {showCol('amount') && (
                        <span className={`font-bold text-sm ${record.type === 'INCOME' ? 'text-[#007AFF]' : 'text-[#FF3B30]'}`}>
                          {formatCurrency(locale, record.amount)}
                        </span>
                      )}
                    </div>
                    {showCol('recordIdShort') && (
                      <div className="text-xs font-mono text-gray-400">{t('recordIdShort')}: {record.id.slice(-8)}</div>
                    )}
                    {showCol('category') && <div className="text-sm text-gray-600">{categoryPath(record)}</div>}
                    {(showCol('pool') || showCol('attachmentCount')) && (
                      <div className="text-xs text-gray-400">
                        {[
                          showCol('pool') ? `${t('pool')}: ${record.pool?.name || '-'}` : null,
                          showCol('attachmentCount') ? `${t('attachmentCount')}: ${attachmentCountOf(record)}` : null,
                        ].filter(Boolean).join(' · ')}
                      </div>
                    )}
                    {showCol('content') && record.content && <div className="text-xs text-gray-500 truncate">{record.content}</div>}
                    {showCol('note') && record.note && <div className="text-xs text-gray-500 truncate">{record.note}</div>}
                    <div className="flex justify-between items-center pt-2 mt-2 border-t border-gray-50">
                      <span className="text-xs text-gray-400">
                        {[
                          showCol('role') ? (record.user?.roleName || '-') : null,
                          showCol('status') ? recordStatusLabel(t, record.status) : null,
                        ].filter(Boolean).join(' · ')}
                      </span>
                      <div className="flex gap-2">
                        <button onClick={() => setSelectedRecord(record)} className="text-[#007AFF] font-medium text-xs bg-[#007AFF]/10 px-3 py-1 rounded">{t('detail')}</button>
                        {!record.isReviewing && (
                          <button onClick={() => handleEditClick(record)} className="text-[#007AFF] font-medium text-xs bg-[#007AFF]/10 px-3 py-1 rounded">{t('modify')}</button>
                        )}
                        <button onClick={() => handleDeleteRecord(record.id)} className="text-[#FF3B30] font-medium text-xs bg-[#FF3B30]/10 px-3 py-1 rounded">{t('delete')}</button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {reportTab === 'activities' && (
          <div className="rounded-2xl border border-gray-100 overflow-hidden bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-gray-700 min-w-[720px]">
                <thead className="bg-[#FAFBFC] text-[11px] text-gray-500 uppercase tracking-wider border-b border-gray-100">
                  <tr>
                    {showCol('recordIdShort') && <th className="px-4 py-3 font-semibold">{t('recordIdShort')}</th>}
                    {showCol('activityTitle') && <th className="px-4 py-3 font-semibold">{t('activityTitle')}</th>}
                    {showCol('activityDate') && <th className="px-4 py-3 font-semibold">{t('activityDate')}</th>}
                    {showCol('category') && <th className="px-4 py-3 font-semibold">{t('categoryPath')}</th>}
                    {showCol('reminderDays') && <th className="px-4 py-3 font-semibold">{t('reminderDays')}</th>}
                    {showCol('activityVisibility') && <th className="px-4 py-3 font-semibold">{t('activityVisibility')}</th>}
                    {showCol('role') && <th className="px-4 py-3 font-semibold">{t('role')}</th>}
                    {showCol('attachmentCount') && <th className="px-4 py-3 font-semibold">{t('attachmentCount')}</th>}
                    {showCol('content') && <th className="px-4 py-3 font-semibold">{t('content')}</th>}
                    {showCol('note') && <th className="px-4 py-3 font-semibold">{t('note')}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {activities.length === 0 ? (
                    <tr>
                      <td colSpan={Math.max(visibleColumnIds.length, 1)} className="p-8 text-center text-gray-400 font-medium">{t('noDataTrySearch')}</td>
                    </tr>
                  ) : (
                    sortedActivities.map(item => (
                      <tr key={item.id} className="hover:bg-[#F8FAFF]">
                        {showCol('recordIdShort') && <td className="px-4 py-3 font-mono text-xs text-gray-500">{item.id.slice(-8)}</td>}
                        {showCol('activityTitle') && <td className="px-4 py-3 font-medium">{item.title}</td>}
                        {showCol('activityDate') && <td className="px-4 py-3 whitespace-nowrap">{new Date(item.eventDate).toLocaleDateString(dateLocale)}</td>}
                        {showCol('category') && <td className="px-4 py-3 max-w-[200px]">{categoryPath(item)}</td>}
                        {showCol('reminderDays') && <td className="px-4 py-3">{item.reminderDays}</td>}
                        {showCol('activityVisibility') && <td className="px-4 py-3">{item.visibility === 'PRIVATE' ? t('privateActivity') : t('publicActivity')}</td>}
                        {showCol('role') && <td className="px-4 py-3">{item.user?.roleName || '-'}</td>}
                        {showCol('attachmentCount') && <td className="px-4 py-3 text-center">{attachmentCountOf(item)}</td>}
                        {showCol('content') && <td className="px-4 py-3 max-w-[180px] truncate text-gray-500">{item.content || '-'}</td>}
                        {showCol('note') && <td className="px-4 py-3 max-w-[220px] truncate text-gray-500">{item.note || '-'}</td>}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {reportTab === 'contracts' && (
          <div className="rounded-2xl border border-gray-100 overflow-hidden bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-gray-700 min-w-[960px]">
                <thead className="bg-[#FAFBFC] text-[11px] text-gray-500 uppercase tracking-wider border-b border-gray-100">
                  <tr>
                    {showCol('recordIdShort') && <th className="px-4 py-3 font-semibold">{t('recordIdShort')}</th>}
                    {showCol('contractTitle') && <th className="px-4 py-3 font-semibold">{t('contractTitle')}</th>}
                    {showCol('type') && <th className="px-4 py-3 font-semibold">{t('type')}</th>}
                    {showCol('effectiveDate') && <th className="px-4 py-3 font-semibold">{t('effectiveDate')}</th>}
                    {showCol('expiryDate') && <th className="px-4 py-3 font-semibold">{t('expiryDate')}</th>}
                    {showCol('category') && <th className="px-4 py-3 font-semibold">{t('categoryPath')}</th>}
                    {showCol('pool') && <th className="px-4 py-3 font-semibold">{t('pool')}</th>}
                    {showCol('amount') && <th className="px-4 py-3 font-semibold">{t('amount')}</th>}
                    {showCol('role') && <th className="px-4 py-3 font-semibold">{t('role')}</th>}
                    {showCol('attachmentCount') && <th className="px-4 py-3 font-semibold">{t('attachmentCount')}</th>}
                    {showCol('content') && <th className="px-4 py-3 font-semibold">{t('content')}</th>}
                    {showCol('note') && <th className="px-4 py-3 font-semibold">{t('note')}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {contracts.length === 0 ? (
                    <tr>
                      <td colSpan={Math.max(visibleColumnIds.length, 1)} className="p-8 text-center text-gray-400 font-medium">{t('noDataTrySearch')}</td>
                    </tr>
                  ) : (
                    sortedContracts.map(item => (
                      <tr key={item.id} className="hover:bg-[#F8FAFF]">
                        {showCol('recordIdShort') && <td className="px-4 py-3 font-mono text-xs text-gray-500">{item.id.slice(-8)}</td>}
                        {showCol('contractTitle') && <td className="px-4 py-3 font-medium">{item.title}</td>}
                        {showCol('type') && (
                          <td className="px-4 py-3">
                            <span className={`px-2 py-1 rounded-md text-xs font-semibold ${
                              item.type === 'INCOME' ? 'bg-[#007AFF]/10 text-[#007AFF]' : 'bg-[#FF3B30]/10 text-[#FF3B30]'
                            }`}>
                              {item.type === 'INCOME' ? t('income') : t('expense')}
                            </span>
                          </td>
                        )}
                        {showCol('effectiveDate') && <td className="px-4 py-3 whitespace-nowrap">{new Date(item.effectiveDate).toLocaleDateString(dateLocale)}</td>}
                        {showCol('expiryDate') && <td className="px-4 py-3 whitespace-nowrap">{new Date(item.expiryDate).toLocaleDateString(dateLocale)}</td>}
                        {showCol('category') && <td className="px-4 py-3 max-w-[200px]">{categoryPath(item)}</td>}
                        {showCol('pool') && <td className="px-4 py-3">{item.pool?.name || '-'}</td>}
                        {showCol('amount') && (
                          <td className={`px-4 py-3 font-bold whitespace-nowrap ${item.type === 'INCOME' ? 'text-[#007AFF]' : 'text-[#FF3B30]'}`}>
                            {formatCurrency(locale, item.amount)}
                          </td>
                        )}
                        {showCol('role') && <td className="px-4 py-3">{item.user?.roleName || '-'}</td>}
                        {showCol('attachmentCount') && <td className="px-4 py-3 text-center">{attachmentCountOf(item)}</td>}
                        {showCol('content') && <td className="px-4 py-3 max-w-[140px] truncate text-gray-500">{item.content || '-'}</td>}
                        {showCol('note') && <td className="px-4 py-3 max-w-[180px] truncate text-gray-500">{item.note || '-'}</td>}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {editingRecord && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-end md:items-center justify-center p-0 md:p-4 backdrop-blur-sm">
          <div className="bg-white rounded-t-3xl md:rounded-3xl w-full max-w-2xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-4 md:p-5 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
              <h3 className="text-lg font-bold text-gray-900">{t('editRecordRequest')}</h3>
              <button onClick={() => setEditingRecord(null)} className="p-2 bg-gray-200 hover:bg-gray-300 rounded-full text-gray-600 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
              </button>
            </div>

            <div className="p-4 md:p-6 space-y-4 md:space-y-5 overflow-y-auto">
              <div className="flex space-x-3 mb-2 md:mb-4">
                <button
                  className={`px-5 py-2 rounded-lg font-semibold text-sm transition-all shadow-sm ${editType === 'EXPENSE' ? 'bg-[#FF3B30] text-white' : 'bg-[#F2F2F7] text-gray-600'}`}
                  onClick={() => { setEditType('EXPENSE'); setEditCategoryId(''); setEditSubCategoryId(''); }}
                >
                  {t('expense')}
                </button>
                <button
                  className={`px-5 py-2 rounded-lg font-semibold text-sm transition-all shadow-sm ${editType === 'INCOME' ? 'bg-[#007AFF] text-white' : 'bg-[#F2F2F7] text-gray-600'}`}
                  onClick={() => { setEditType('INCOME'); setEditCategoryId(''); setEditSubCategoryId(''); }}
                >
                  {t('income')}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase">{t('date')}</label>
                  <input type="date" value={editDate} onChange={e => setEditDate(e.target.value)} className={inputClass} />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase">{t('mainCategory')}</label>
                  <select value={editCategoryId} onChange={e => { setEditCategoryId(e.target.value); setEditSubCategoryId(''); setEditThirdCategoryId(''); }} className={inputClass}>
                    <option value="">{t('selectCategory')}</option>
                    {categories.filter(c => c.type === editType && !c.parentId).map(cat => (
                      <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase">{t('amount')} (HKD$)</label>
                  <input type="number" step="0.01" value={editAmount} onChange={e => setEditAmount(e.target.value)} className={inputClass} />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase">{t('subCategory')}</label>
                  <select value={editSubCategoryId} onChange={e => { setEditSubCategoryId(e.target.value); setEditThirdCategoryId('') }} className={inputClass}>
                    <option value="">{t('noSubCategory')}</option>
                    {editCurrentCategory?.children?.map((sub: any) => (
                      <option key={sub.id} value={sub.id}>{sub.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase">{t('grandCategory')}</label>
                  <select value={editThirdCategoryId} onChange={e => setEditThirdCategoryId(e.target.value)} className={inputClass}>
                    <option value="">{t('noGrandCategory')}</option>
                    {editCurrentSubCategory?.children?.map((third: any) => (
                      <option key={third.id} value={third.id}>{third.name}</option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase">{t('contentOptional')}</label>
                  <input value={editContent} onChange={e => setEditContent(e.target.value)} className={inputClass} placeholder={t('contentPlaceholder')} />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase">{t('note')}</label>
                  <textarea value={editNote} onChange={e => setEditNote(e.target.value)} rows={4} className={inputClass} placeholder={t('noteLongPlaceholder')} />
                </div>

                <div className="md:col-span-2 rounded-2xl border border-dashed border-gray-200 p-4 bg-[#F2F2F7]/50">
                  <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <label className="block text-xs font-semibold text-gray-500 uppercase">{t('appendAttachment')} <span className="normal-case font-normal">({t('attachmentAcceptHint')})</span></label>
                    <OcrNoteButton
                      locale={locale}
                      attachments={editAttachments}
                      context="record-edit"
                      onResolved={appendRecognizedText}
                      disabled={isSubmittingEdit}
                    />
                  </div>
                  <input type="file" accept="image/*,application/pdf" onChange={handleEditAttachmentChange} className="w-full text-sm text-gray-600 file:mr-4 file:py-2.5 file:px-5 file:rounded-xl file:border-0 file:text-sm file:font-semibold file:bg-[#007AFF]/10 file:text-[#007AFF]" />
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <LedgerAttachmentKindSelect
                      locale={locale}
                      value={editLedgerKind}
                      onChange={setEditLedgerKind}
                      disabled={isSubmittingEdit}
                      className={inputClass}
                    />
                    <input
                      type="text"
                      value={editAttachmentNote}
                      onChange={(e) => {
                        const value = e.target.value
                        setEditAttachmentNote(value)
                        setEditAttachments((prev) =>
                          prev.map((item, index) =>
                            index === (editAttachments[ocrAttachmentIndex] ? ocrAttachmentIndex : 0)
                              ? { ...item, note: value }
                              : item
                          )
                        )
                      }}
                      placeholder={t('attachmentNotePlaceholder')}
                      className={inputClass}
                    />
                  </div>
                  {editAttachments.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {editAttachments.length > 1 && (
                        <div className="text-xs font-medium text-[#007AFF]">
                          {t('pdfPagesReady').replace('{{count}}', String(editAttachments.length))}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {editAttachments.map((item, index) => (
                          <div
                            key={`${item.size}-${index}-${item.pageIndex || 0}`}
                            className={`relative rounded-lg border p-1 ${
                              index === ocrAttachmentIndex ? 'border-[#007AFF] ring-2 ring-[#007AFF]/20' : 'border-gray-200'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setOcrAttachmentIndex(index)
                                setEditAttachmentNote(item.note || '')
                              }}
                              className="block"
                            >
                              <img src={item.url} alt="" className="h-16 w-16 rounded object-cover" />
                              {(item.pageIndex || editAttachments.length > 1) && (
                                <div className="mt-0.5 text-center text-[10px] text-gray-500">
                                  {item.pageIndex ?? index + 1}
                                </div>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => removeEditAttachmentAt(index)}
                              className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-gray-800 text-[10px] leading-none text-white"
                              aria-label={t('delete')}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-3 pt-4 border-t border-gray-100">
                <button
                  onClick={() => setEditingRecord(null)}
                  className="flex-1 py-3 bg-gray-200 hover:bg-gray-300 text-gray-800 rounded-xl font-semibold shadow-sm transition-colors"
                >
                  {t('cancel')}
                </button>
                <button
                  onClick={submitEdit}
                  disabled={isSubmittingEdit}
                  className="flex-1 py-3 bg-[#007AFF] hover:bg-[#0066CC] text-white rounded-xl font-semibold shadow-sm transition-colors disabled:opacity-50"
                >
                  {t('saveAndSubmitReview')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedRecord && (
        <RecordDetailModal record={selectedRecord} locale={locale} onClose={() => setSelectedRecord(null)} />
      )}
    </div>
  )
}
