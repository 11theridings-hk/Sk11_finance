'use server'

import { getSession } from '@/app/actions/auth'
import prisma from '@/lib/prisma'
import type { UserProfileSnapshotInput } from '@/lib/userProfile'
import {
  normalizeContactPhoneInput,
  syncWhatsAppBindingForUser,
} from '@/lib/whatsapp/phoneSync'

async function requireAdmin() {
  const s = await getSession()
  if (!s || !s.isAdmin) throw new Error('Admin permission required')
  return s
}

async function requireSession() {
  const s = await getSession()
  if (!s) throw new Error('Authentication required')
  return s
}

function ser<T>(x: T): T {
  return JSON.parse(JSON.stringify(x))
}

export async function getMyProfile(userId: string) {
  const s = await requireSession()
  if (!s.isAdmin && s.userId !== userId) throw new Error('Forbidden')
  const profile = await prisma.userProfile.findUnique({ where: { userId } })
  return ser(profile)
}

export type UserProfileSaveInput = UserProfileSnapshotInput & {
  emergencyName?: string | null
  emergencyPhone?: string | null
  dateOfTermination?: Date | string | null
}

export async function saveMyProfile(userId: string, profile: UserProfileSaveInput) {
  const s = await requireSession()
  if (!s.isAdmin && s.userId !== userId) throw new Error('Forbidden')
  if (!profile.legalNameEn || !profile.legalNameEn.trim()) {
    throw new Error('legalNameEn 為必填')
  }

  const phoneNorm = normalizeContactPhoneInput(profile.contactPhone)
  if (!phoneNorm.ok) throw new Error(phoneNorm.error)
  const contactPhone = phoneNorm.phoneE164

  const existing = await prisma.userProfile.findUnique({ where: { userId } })

  // 受僱資料（職稱／部門／入職／離職／預設底薪／年假額度）僅管理員可改；成員儲存時保留原值
  const employment = s.isAdmin
    ? {
        jobTitle: profile.jobTitle || null,
        department: profile.department || null,
        dateJoined: profile.dateJoined ? new Date(profile.dateJoined as string) : null,
        dateOfTermination: profile.dateOfTermination
          ? new Date(profile.dateOfTermination as string)
          : null,
        defaultBaseSalaryHkd: profile.defaultBaseSalaryHkd ?? 0,
        annualLeaveDaysPerYear: profile.annualLeaveDaysPerYear ?? 0,
      }
    : {
        jobTitle: existing?.jobTitle ?? null,
        department: existing?.department ?? null,
        dateJoined: existing?.dateJoined ?? null,
        dateOfTermination: existing?.dateOfTermination ?? null,
        defaultBaseSalaryHkd: existing?.defaultBaseSalaryHkd ?? 0,
        annualLeaveDaysPerYear: existing?.annualLeaveDaysPerYear ?? 0,
      }

  const data = {
    legalNameEn: profile.legalNameEn,
    legalNameZh: profile.legalNameZh || null,
    hkid: profile.hkid || null,
    passportNo: profile.passportNo || null,
    dateOfBirth: profile.dateOfBirth ? new Date(profile.dateOfBirth as string) : null,
    ...employment,
    bankName: profile.bankName || null,
    bankAccountNo: profile.bankAccountNo || null,
    mpfAccountNo: profile.mpfAccountNo || null,
    addressLine1: profile.addressLine1 || null,
    addressLine2: profile.addressLine2 || null,
    contactPhone,
    contactEmail: profile.contactEmail || null,
    emergencyName: profile.emergencyName || null,
    emergencyPhone: profile.emergencyPhone || null,
  }

  const saved = await prisma.userProfile.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  })
  await syncWhatsAppBindingForUser(userId, contactPhone)
  return ser(saved)
}

export async function adminUpdateUserProfile(userId: string, profile: UserProfileSaveInput) {
  await requireAdmin()
  return saveMyProfile(userId, profile)
}
