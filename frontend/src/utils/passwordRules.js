export function passwordRuleError(value, registering = false) {
  if (!value) return registering ? 'وارد کردن رمز عبور الزامی است.' : 'رمز جدید را وارد کنید.'
  if (value !== value.trim()) return 'ابتدا و انتهای رمز نباید فاصله باشد.'
  const length = [...value].length
  if (length > 128) return 'رمز باید حداکثر ۱۲۸ نویسه داشته باشد.'
  if (registering && length < 8) return 'رمز عبور باید حداقل ۸ کاراکتر باشد.'
  if (length < 8 || !/\p{L}/u.test(value) || !/\p{Nd}/u.test(value)) {
    return 'رمز باید حداقل ۸ نویسه و شامل حرف و عدد باشد.'
  }
}
