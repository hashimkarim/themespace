import type { FontFamilies } from "./theme";
import { fontRoles } from "./theme";

/** Words to try a font on, in the script it's being chosen for. */
export type Sample = {
  heading: string;
  body: string;
  button: string;
  rtl?: boolean;
};
export const samples: Record<string, Sample> = {
  "": {
    heading: "Make it feel like you",
    body: "Somewhere between the first coffee and the last open tab, a place becomes yours. Good type is most of the reason: it sets the pace, the tone, and how long you want to stay.",
    button: "Get comfortable",
  },
  "latin-ext": {
    heading: "Zażółć gęślą jaźń",
    body: "Příliš žluťoučký kůň úpěl ďábelské ódy. Árvíztűrő tükörfúrógép. Pijamalı hasta yağız şoföre çabucak güvendi.",
    button: "Pokračovať",
  },
  vietnamese: {
    heading: "Nơi này là của bạn",
    body: "Do bạch kim rất quý nên sẽ dùng để lắp vô xương. Tiếng Việt cần những dấu thanh rõ ràng, không chạm vào nhau.",
    button: "Bắt đầu",
  },
  cyrillic: {
    heading: "Пусть будет по‑твоему",
    body: "Съешь же ещё этих мягких французских булок, да выпей чаю. Жебракують філософи при ґанку церкви в Гадячі.",
    button: "Начать",
  },
  greek: {
    heading: "Κάνε το δικό σου",
    body: "Ξεσκεπάζω την ψυχοφθόρα βδελυγμία. Τα καλά γράμματα δίνουν ρυθμό και τόνο σε κάθε σελίδα.",
    button: "Ξεκίνα",
  },
  arabic: {
    heading: "اجعل المكان يشبهك",
    body: "نص حكيم له سر قاطع وذو شأن عظيم مكتوب على ثوب أخضر ومغلف بجلد أزرق.",
    button: "ابدأ الآن",
    rtl: true,
  },
  hebrew: {
    heading: "שיהיה לגמרי שלך",
    body: "דג סקרן שט בים מאוכזב ולפתע מצא חברה. אותיות טובות קובעות את הקצב ואת הטון.",
    button: "מתחילים",
    rtl: true,
  },
  devanagari: {
    heading: "इसे अपना बनाएँ",
    body: "ऋषियों को सताने वाले दुष्ट राक्षसों के राजा रावण का सर्वनाश करने वाले विष्णुवतार भगवान श्रीराम।",
    button: "शुरू करें",
  },
  bengali: {
    heading: "নিজের মতো করে নিন",
    body: "ভালো হরফ একটি পাতার ছন্দ আর সুর ঠিক করে দেয়, আর বলে দেয় আপনি কতক্ষণ থাকবেন।",
    button: "শুরু করুন",
  },
  tamil: {
    heading: "உங்களுடையதாக்குங்கள்",
    body: "நல்ல எழுத்துரு ஒரு பக்கத்தின் வேகத்தையும் தொனியையும் தீர்மானிக்கிறது.",
    button: "தொடங்கு",
  },
  thai: {
    heading: "ทำให้เป็นแบบคุณ",
    body: "เป็นมนุษย์สุดประเสริฐเลิศคุณค่า กว่าบรรดาฝูงสัตว์เดรัจฉาน จงฝ่าฟันพัฒนาวิชาการ",
    button: "เริ่มเลย",
  },
  georgian: {
    heading: "გახადე ის შენი",
    body: "კარგი შრიფტი განსაზღვრავს გვერდის რიტმსა და ტონს და იმას, რამდენ ხანს დარჩები.",
    button: "დაწყება",
  },
  armenian: {
    heading: "Թող քոնը լինի",
    body: "Լավ տառատեսակը որոշում է էջի ռիթմն ու տոնը, և թե որքան կուզես մնալ։",
    button: "Սկսել",
  },
};

/** The same fonts, whatever order they were chosen in. */
export const sameFonts = (a: FontFamilies, b: FontFamilies) =>
  fontRoles.every((role) => a[role] === b[role]);

type Pools = { text: string[]; heading: string[]; mono: string[] };
/** A pairing worth trying: calm text, a heading with more to say, and code. */
export function shuffleFonts(
  { text, heading, mono }: Pools,
  random = Math.random,
): FontFamilies {
  const pick = (list: string[]) =>
    list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const body = pick(text);
  return {
    body,
    heading: pick(heading.filter((name) => name !== body)),
    mono: pick(mono),
  };
}
