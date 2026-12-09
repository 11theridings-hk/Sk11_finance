'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireSession } from '@/lib/auth'
import { requireModule } from '@/lib/modules'
import {
  createContactRecord,
  deleteContactRecord,
  updateContactRecord,
  type ContactInput,
} from '@/lib/contacts'

function readContact(formData: FormData): ContactInput {
  return {
    name: String(formData.get('name') || '').trim(),
    companyName: String(formData.get('companyName') || '').trim() || null,
    title: String(formData.get('title') || '').trim() || null,
    phone: String(formData.get('phone') || '').trim() || null,
    email: String(formData.get('email') || '').trim() || null,
    address: String(formData.get('address') || '').trim() || null,
    taxId: String(formData.get('taxId') || '').trim() || null,
    note: String(formData.get('note') || '').trim() || null,
  }
}

export async function createContact(formData: FormData) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  const contact = await createContactRecord(session, readContact(formData))
  revalidatePath('/contacts')
  redirect(`/contacts/${contact.id}`)
}

export async function updateContact(id: string, formData: FormData) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  await updateContactRecord(session, id, readContact(formData))
  revalidatePath('/contacts')
  revalidatePath(`/contacts/${id}`)
  redirect(`/contacts/${id}`)
}

export async function deleteContact(id: string) {
  const session = await requireSession()
  await requireModule('quotes-ops')
  await deleteContactRecord(session, id)
  revalidatePath('/contacts')
  redirect('/contacts')
}
