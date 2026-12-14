const persianDigits = '۰۱۲۳۴۵۶۷۸۹'
const arabicDigits = '٠١٢٣٤٥٦٧٨٩'

export const toPersianDigits = value =>
  String(value).replace(/[0-9]/g, digit => persianDigits[Number(digit)])

export const toAsciiDigits = value =>
  String(value).replace(/[۰-۹٠-٩]/g, digit =>
    String(persianDigits.includes(digit) ? persianDigits.indexOf(digit) : arabicDigits.indexOf(digit))
  )
