import React from 'react'
import ConfirmDialog from './ConfirmDialog'

export default function SimilarResourceDialog({ matches, onCancel, onConfirm }) {
  const title = matches.includes('title')
  const isbn = matches.includes('isbn')
  const message = title && isbn ? 'عنوان و شابک واردشده قبلاً ثبت شده‌اند.'
    : isbn ? 'منبع دیگری با همین شابک وجود دارد.' : 'منبع دیگری با عنوان مشابه وجود دارد.'
  return (
    <ConfirmDialog title="مشخصات مشابه پیدا شد" kind="similar" action="تأیید و ذخیره"
      onCancel={onCancel} onConfirm={onConfirm}>
      {message} اگر این منبع نسخهٔ متفاوتی است، ذخیره را تأیید کنید. با انصراف می‌توانید مشخصات را اصلاح کنید.
    </ConfirmDialog>
  )
}
