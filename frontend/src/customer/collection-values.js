export const amountMaximum = 99999999.99;
export const durationMaximum = 2147483647;

export function inclusiveEndDate(start, duration) {
  const months = Number(duration);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) ||
      !Number.isInteger(months) || months < 1 || months > durationMaximum) return "";
  const date = new Date(start + "T00:00:00Z");
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== start) return "";
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(+date);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  // If the anniversary day does not exist, the term runs through that month.
  date.setUTCDate(Math.min(day - 1, last.getUTCDate()));
  return date.getUTCFullYear() <= 9999 ? date.toISOString().slice(0, 10) : "";
}

const units = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function integerWords(n) {
  if (n < 20) return units[n];
  if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? " " + units[n % 10] : "");
  for (const [scale, name] of [[10000000, "Crore"], [100000, "Lakh"], [1000, "Thousand"], [100, "Hundred"]]) {
    if (n < scale) continue;
    const quotient = Math.floor(n / scale);
    const rest = n % scale;
    const join = scale === 1000 && quotient === 1 ? " and " : " ";
    return integerWords(quotient) + " " + name + (rest ? join + integerWords(rest) : "");
  }
}

export function financialWords(value) {
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value ?? "") ||
      Number(value) > amountMaximum) return "";
  const [wholeText, decimals = ""] = String(value).split(".");
  const whole = Number(wholeText);
  const paise = Number(decimals.padEnd(2, "0"));
  if (!paise) return integerWords(whole);
  const fraction = integerWords(paise) + (paise === 1 ? " Paisa" : " Paise");
  if (!whole) return fraction;
  return integerWords(whole) + (whole === 1 ? " Rupee and " : " Rupees and ") + fraction;
}


export function liveAmountWords(value) {
  const words = financialWords(value);
  if (!words) return "";
  const english = (text) => text
    .replace(/Hundred (?=(?:One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Eleven|Twelve|Thirteen|Fourteen|Fifteen|Sixteen|Seventeen|Eighteen|Nineteen|Twenty|Thirty|Forty|Fifty|Sixty|Seventy|Eighty|Ninety)\b)/g, "Hundred and ")
    .replace(/(Twenty|Thirty|Forty|Fifty|Sixty|Seventy|Eighty|Ninety) (One|Two|Three|Four|Five|Six|Seven|Eight|Nine)\b/g, "$1-$2");
  const [wholeText, decimals = ""] = String(value).split(".");
  const whole = Number(wholeText);
  const paise = Number(decimals.padEnd(2, "0"));
  const rupees = english(financialWords(String(whole)));
  const fraction = paise ? " and " + english(financialWords(String(paise))) + (paise === 1 ? " Paisa" : " Paise") : "";
  return "Rupees " + rupees + fraction + " Only";
}
