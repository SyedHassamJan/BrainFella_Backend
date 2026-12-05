import { Pathway } from 'src/types/enums';
import type { NextStep } from './pathway-rules';

/**
 * Urdu display text for the pathways. DRAFT TRANSLATION: written for the
 * prototype and not yet checked by a native-speaking clinician. It is shown
 * only when the patient chooses Urdu; answers are always stored with the
 * English option values, so the routing rules are the same in both languages.
 *
 * The standardized questionnaires (OCI-R, MDQ) are NOT translated here: only a
 * validated, permitted translation may be used for a scored instrument.
 */
export const UR_TRANSLATION_STATUS = 'DRAFT' as const;
export const UR_TRANSLATION_NOTE = 'اردو ترجمہ ابتدائی مسودہ ہے اور ابھی کسی ماہر نے اس کا جائزہ نہیں لیا۔';

/** Option labels, keyed by the English value that is stored. */
export const OPTION_UR: Record<string, string> = {
  Yes: 'ہاں',
  No: 'نہیں',
  'Not sure': 'یقین نہیں',
  'Prefer not to say': 'نہیں بتانا چاہتا / چاہتی',
  'Not at all': 'بالکل نہیں',
  'A little': 'تھوڑا سا',
  'Quite a lot': 'کافی زیادہ',
  Severely: 'بہت شدید',
  'Less than 1 hour': 'ایک گھنٹے سے کم',
  '1 to 3 hours': '1 سے 3 گھنٹے',
  '3 to 8 hours': '3 سے 8 گھنٹے',
  'More than 8 hours': '8 گھنٹے سے زیادہ',
};

export const QUESTION_UR: Record<string, { text: string; help?: string }> = {
  'safety-now': {
    text: 'کیا اس وقت آپ کو اپنے آپ کو یا کسی اور کو نقصان پہنچانے کے خیالات آ رہے ہیں؟',
    help: 'اگر آپ اس وقت خطرے میں ہیں تو براہِ کرم اُمنگ (0317-4288665) پر کال کریں یا قریبی ایمرجنسی میں جائیں۔ پہلے یہ سوالات مکمل کرنا ضروری نہیں۔',
  },
  'ocd-intrusive': { text: 'کیا آپ کو بار بار ایسے خیالات، تصویریں یا خواہشات آتی ہیں جو ناپسندیدہ لگیں یا جن پر قابو پانا مشکل ہو؟' },
  'ocd-rituals': { text: 'کیا آپ خود کو کچھ کام یا ذہنی عمل بار بار دہرانے پر مجبور محسوس کرتے ہیں، جیسے چیک کرنا، دھونا، گننا یا بار بار تسلی مانگنا؟' },
  'ocd-resist': { text: 'اگر آپ وہ کام یا عمل نہ کرنے کی کوشش کریں تو کیا ہوتا ہے؟' },
  'ocd-time': { text: 'یہ خیالات یا عادات دن میں تقریباً کتنا وقت لیتی ہیں؟' },
  'ocd-impact': { text: 'کیا یہ آپ کی پڑھائی، کام، رشتوں، نیند یا روزمرہ کاموں میں رکاوٹ بنتے ہیں؟' },
  'ocd-onset': { text: 'آپ نے یہ تجربات پہلی بار کب محسوس کیے، اور کیا وقت کے ساتھ ان میں کوئی تبدیلی آئی ہے؟' },
  'ocd-professional': { text: 'کیا آپ نے ان پریشانیوں کے بارے میں کسی ماہر سے بات کی ہے؟' },
  'bp-periods': { text: 'کیا کبھی ایسے دور آئے ہیں جب آپ کا موڈ یا توانائی آپ کے عام حال سے بہت مختلف تھی؟' },
  'bp-sleep': { text: 'ان دنوں میں کیا آپ کو بہت کم نیند کی ضرورت پڑتی تھی، پھر بھی آپ توانائی سے بھرپور محسوس کرتے تھے؟' },
  'bp-speech': { text: 'کیا آپ بہت تیز بولتے تھے، خیالات تیزی سے دوڑتے تھے یا آپ غیر معمولی حد تک پُراعتماد محسوس کرتے تھے؟' },
  'bp-risk': { text: 'کیا آپ نے زیادہ خطرے مول لیے، زیادہ پیسے خرچ کیے یا غیر معمولی فیصلے کیے؟' },
  'bp-duration': { text: 'یہ تبدیلی کتنے عرصے تک رہی، اور کیا دوسرے لوگوں نے اسے محسوس کیا؟' },
  'bp-low': { text: 'کیا آپ پر ایسے دور بھی آئے ہیں جب موڈ اداس رہا، توانائی کم رہی یا کسی چیز میں دلچسپی نہ رہی؟' },
  'bp-impact': { text: 'کیا ان تبدیلیوں نے آپ کی پڑھائی، کام، رشتوں، پیسوں یا حفاظت پر اثر ڈالا؟' },
  'bp-now': { text: 'کیا ایسا دور اس وقت چل رہا ہے، مثلاً کئی راتیں بہت کم نیند کے باوجود توانائی سے بھرپور محسوس کرنا؟' },
  'bp-professional': { text: 'کیا آپ کا کبھی کسی ماہر نے باقاعدہ معائنہ کیا ہے؟' },
};

export const PATHWAY_UR: Record<Pathway, { name: string; intro: string }> = {
  OCD: {
    name: 'او سی ڈی سے متعلق پریشانیاں',
    intro: 'ناپسندیدہ خیالات اور بار بار دہرائے جانے والے کاموں کے بارے میں چند سوالات۔ اپنے الفاظ میں جواب دیں، جو سوال نہ چاہیں چھوڑ دیں۔ یہ کوئی امتحان نہیں اور اس سے کسی بیماری کی تشخیص نہیں ہوتی۔',
  },
  BIPOLAR: {
    name: 'بائی پولر سے متعلق پریشانیاں',
    intro: 'آپ کے عام حال کے مقابلے میں موڈ، توانائی اور نیند میں تبدیلیوں کے بارے میں چند سوالات۔ اپنے الفاظ میں جواب دیں، جو سوال نہ چاہیں چھوڑ دیں۔ اس سے کسی بیماری کی تشخیص نہیں ہوتی۔',
  },
};

export const NEXT_STEP_TEXT_UR: Record<NextStep, string> = {
  urgent_support:
    'براہِ کرم ابھی مدد حاصل کریں۔ اُمنگ ہیلپ لائن (0317-4288665) پر کال کریں یا قریبی ایمرجنسی میں جائیں۔ اگر ممکن ہو تو کسی قابلِ اعتماد شخص کو بتائیں کہ آپ کیسا محسوس کر رہے ہیں۔ ایپ میں پہلے کچھ مکمل کرنا ضروری نہیں۔',
  prompt_assessment:
    'آپ کے جوابات ایسے تجربات بیان کرتے ہیں جن پر جلد کسی مستند ماہرِ نفسیات سے بات کرنا بہتر ہے۔ اگلے چند دنوں میں کسی تھراپسٹ یا سائیکاٹرسٹ سے سیشن بک کرنے پر غور کریں۔',
  routine_assessment:
    'آپ کے جوابات سے لگتا ہے کہ کسی مستند ماہر سے مزید معائنہ مفید ہو سکتا ہے۔ جب آپ تیار ہوں، Care ٹیب سے سیشن بک کر سکتے ہیں۔',
  information:
    'آپ کے جوابات فوری مدد کی ضرورت کی نشاندہی نہیں کرتے۔ اس راستے کی سرگرمیاں آپ کے لیے موجود ہیں، اور آپ کسی بھی وقت کسی ماہر سے بات کر سکتے ہیں۔',
};
