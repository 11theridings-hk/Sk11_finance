'use client'

import { useState, useTransition } from 'react'
import { isRedirectError } from 'next/dist/client/components/redirect-error'
import { deleteUser } from '@/app/actions/users'

export default function DeleteUserButton({
  userId,
  userName,
}: {
  userId: string
  userName: string
}) {
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  function onDelete() {
    setError('')
    if (!window.confirm(`確定刪除用戶「${userName}」？\n其報價／日誌等紀錄會轉交目前登入管理員。`)) {
      return
    }
    startTransition(async () => {
      try {
        await deleteUser(userId)
      } catch (err) {
        if (isRedirectError(err)) throw err
        setError(err instanceof Error ? err.message : '刪除失敗')
      }
    })
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={onDelete}
        disabled={pending}
        className="text-sm font-semibold text-red-600 disabled:opacity-50"
      >
        {pending ? '刪除中…' : '刪除此用戶'}
      </button>
      {error ? <p className="mt-1 text-sm text-red-600">{error}</p> : null}
    </div>
  )
}
