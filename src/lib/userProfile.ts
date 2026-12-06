/** Shared UserProfile field shape for admin / self profile forms. */

export type UserProfileSnapshotInput = {
  legalNameEn: string
  legalNameZh?: string | null
  hkid?: string | null
  passportNo?: string | null
  dateOfBirth?: Date | string | null
  jobTitle?: string | null
  department?: string | null
  dateJoined?: Date | string | null
  bankName?: string | null
  bankAccountNo?: string | null
  mpfAccountNo?: string | null
  addressLine1?: string | null
  addressLine2?: string | null
  contactPhone?: string | null
  contactEmail?: string | null
  defaultBaseSalaryHkd?: number | null
  annualLeaveDaysPerYear?: number | null
}
