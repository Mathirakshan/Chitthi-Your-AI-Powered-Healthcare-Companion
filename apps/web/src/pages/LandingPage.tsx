import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  FileSearch,
  FileText,
  Globe,
  Mic,
  ShieldCheck,
  Sparkles,
  Users,
  Volume2,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES, UI_NOTICE_TEXT, type SupportedLanguage } from '@chitthi/shared';
import { ChitthiRobot } from '../components/ChitthiRobot';
import { LanguageSelector } from '../components/LanguageSelector';
import { VoiceVisualizer } from '../components/VoiceVisualizer';

interface LandingPageProps {
  language: SupportedLanguage;
  isSpeaking: boolean;
  audioLevel?: number;
  audioBands?: number[];
  onSelectLanguage: (lang: SupportedLanguage) => void;
  onStartApp: () => void;
  onTrySample: () => void;
  onPlayGreeting: () => void;
}

const LANDING_STRINGS: Record<
  SupportedLanguage,
  {
    navHow: string;
    navFeatures: string;
    navSafety: string;
    startUnderstanding: string;
    startShort: string;
    badge: string;
    heroTitle1: string;
    heroTitle2: string;
    heroSubtitle: string;
    seeHowItWorks: string;
    langList: string;
    trySampleLink: string;
    tapGreeting: string;
    askAnythingShort: string;
    floatReady: string;
    floatExplaining: string;
    floatAskDoc: string;
    floatVerified: string;
    howTitle: string;
    howSubtitle: string;
    howSteps: Array<{ step: string; title: string; desc: string; icon: typeof FileText }>;
    meetTitle: string;
    meetDesc: string;
    hearIntro: string;
    featuresTitle: string;
    features: Array<{ title: string; desc: string; icon: typeof FileSearch }>;
    chooseLangTitle: string;
    chooseLangSubtitle: string;
    safetyBadge: string;
    safetyTitle: string;
    safetyRules: string[];
    finalTitle: string;
    getStarted: string;
    trySampleBtn: string;
  }
> = {
  'en-IN': {
    navHow: 'How It Works',
    navFeatures: 'Features',
    navSafety: 'Trust & Safety',
    startUnderstanding: 'Start Understanding',
    startShort: 'Start',
    badge: 'AI-Powered Healthcare Assistant',
    heroTitle1: 'Understand Your Health.',
    heroTitle2: 'In Your Language.',
    heroSubtitle:
      'Your prescriptions and hospital instructions, explained simply through the power of AI and voice.',
    seeHowItWorks: 'See How It Works',
    langList: 'Tamil • English • Hindi',
    trySampleLink: 'Try sample discharge summary →',
    tapGreeting: 'Tap Chitthi to hear your greeting',
    askAnythingShort: 'Ask anything about your prescription',
    floatReady: 'Your medicine instructions are ready.',
    floatExplaining: 'Explaining in Tamil, English & Hindi',
    floatAskDoc: 'Ask me anything about your document.',
    floatVerified: 'Understanding verified!',
    howTitle: 'How Chitthi Works',
    howSubtitle: 'Four calm, guided steps from medical paperwork to clear understanding.',
    howSteps: [
      {
        step: '01',
        title: 'Upload Your Document',
        desc: 'Upload a prescription or hospital discharge summary (PDF, JPG, or PNG).',
        icon: FileText,
      },
      {
        step: '02',
        title: 'Understand Your Instructions',
        desc: 'Review extracted medicines, dosage, and timing with exact source quotes.',
        icon: FileSearch,
      },
      {
        step: '03',
        title: 'Ask Questions by Voice',
        desc: 'Speak naturally in Tamil, English, or Hindi and hear grounded answers.',
        icon: Mic,
      },
      {
        step: '04',
        title: 'Check Your Understanding',
        desc: 'Complete a gentle teach-back check to feel confident about your care plan.',
        icon: CheckCircle2,
      },
    ],
    meetTitle: 'Meet the assistant that speaks your language.',
    meetDesc:
      'Chitthi helps turn complicated medical instructions into simple explanations you can understand. Designed with calm visuals and clear voice guidance for patients and elderly family members.',
    hearIntro: 'Hear Chitthi introduce itself',
    featuresTitle: 'Built for clarity and accessibility',
    features: [
      {
        title: 'Smart Document Reading',
        desc: 'Extracts medicine names, dosages, timings, and follow-ups with source verification.',
        icon: FileSearch,
      },
      {
        title: 'Multilingual Explanation',
        desc: 'Clear, everyday explanations in Tamil, English, and Hindi for patients and elders.',
        icon: Globe,
      },
      {
        title: 'Voice Conversations',
        desc: 'Voice-first interface with natural speech playback and readable captions.',
        icon: Volume2,
      },
      {
        title: 'Understanding Verification',
        desc: 'Friendly teach-back questions confirm comprehension without ever shaming the patient.',
        icon: CheckCircle2,
      },
      {
        title: 'Caregiver Support',
        desc: 'Optional, consent-gated summaries ready to share with family caregivers.',
        icon: Users,
      },
    ],
    chooseLangTitle: 'Choose Your Preferred Language',
    chooseLangSubtitle: 'Switch seamlessly between Tamil, English, and Hindi at any time.',
    safetyBadge: 'Safety First',
    safetyTitle: 'Your instructions matter. Accuracy matters more.',
    safetyRules: [
      'Review extracted instructions before any explanation is generated.',
      'Confirm information with exact source quotes from your document.',
      'Never guess unclear dosage, meal timing, or missing medicine names.',
      'Ask your doctor or hospital immediately when information is missing.',
    ],
    finalTitle: 'Let’s make your health instructions easier to understand.',
    getStarted: 'Get Started',
    trySampleBtn: 'Try Sample Document',
  },
  'ta-IN': {
    navHow: 'எப்படி செயல்படுகிறது',
    navFeatures: 'சிறப்பம்சங்கள்',
    navSafety: 'பாதுகாப்பு',
    startUnderstanding: 'தொடங்கவும்',
    startShort: 'தொடங்கு',
    badge: 'செயற்கை நுண்ணறிவு மருத்துவ உதவியாளர்',
    heroTitle1: 'உங்கள் மருத்துவ வழிமுறைகள்.',
    heroTitle2: 'உங்கள் மொழியில் எளிதாக.',
    heroSubtitle:
      'உங்கள் மருந்து சீட்டு மற்றும் மருத்துவமனை வழிமுறைகளை குரல் மற்றும் எளிய தமிழ் விளக்கங்களுடன் புரிந்துகொள்ளுங்கள்.',
    seeHowItWorks: 'செயல்பாட்டை பார்க்கவும்',
    langList: 'தமிழ் • English • हिंदी',
    trySampleLink: 'மாதிரி ஆவணத்தை முயற்சிக்கவும் →',
    tapGreeting: 'சித்தியின் வணக்கத்தைக் கேட்க தட்டவும்',
    askAnythingShort: 'உங்கள் மருந்து சீட்டு பற்றி கேளுங்கள்',
    floatReady: 'உங்கள் மருந்து வழிமுறைகள் தயாராக உள்ளன.',
    floatExplaining: 'தமிழ், ஆங்கிலம் மற்றும் இந்தியில் விளக்கம்',
    floatAskDoc: 'உங்கள் ஆவணம் பற்றி எதையும் கேளுங்கள்.',
    floatVerified: 'புரிதல் உறுதி செய்யப்பட்டது!',
    howTitle: 'சித்தி எப்படி உதவுகிறது',
    howSubtitle: 'மருத்துவ ஆவணங்களைத் தெளிவாகப் புரிந்துகொள்ள நான்கு எளிய படிகள்.',
    howSteps: [
      {
        step: '01',
        title: 'ஆவணத்தை பதிவேற்றவும்',
        desc: 'மருந்து சீட்டு அல்லது டிஸ்சார்ஜ் சம்மரியை (PDF, JPG, PNG) பதிவேற்றவும்.',
        icon: FileText,
      },
      {
        step: '02',
        title: 'வழிமுறைகளைச் சரிபார்க்கவும்',
        desc: 'மருந்து பெயர், அளவு மற்றும் நேரத்தை அசல் ஆவணத்துடன் சரிபார்த்து உறுதிப்படுத்தவும்.',
        icon: FileSearch,
      },
      {
        step: '03',
        title: 'குரல் மூலம் கேள்வி கேளுங்கள்',
        desc: 'தமிழ், ஆங்கிலம் அல்லது இந்தியில் இயல்பாகப் பேசி விளக்கம் பெறுங்கள்.',
        icon: Mic,
      },
      {
        step: '04',
        title: 'புரிதலை உறுதிப்படுத்தவும்',
        desc: 'எளிய சரிபார்ப்பு கேள்விகள் மூலம் மருந்து விவரங்களைத் தெளிவுபடுத்திக்கொள்ளுங்கள்.',
        icon: CheckCircle2,
      },
    ],
    meetTitle: 'உங்கள் மொழியில் பேசும் மருத்துவ உதவியாளர்.',
    meetDesc:
      'சிக்கலான மருத்துவக் குறிப்புகளை நோயாளிகளும் முதியவர்களும் எளிதில் புரிந்துகொள்ளும் வகையில் சித்தி தெளிவான குரல் வழிகாட்டுதலை வழங்குகிறது.',
    hearIntro: 'சித்தியின் அறிமுகத்தைக் கேளுங்கள்',
    featuresTitle: 'தெளிவு மற்றும் எளிமைக்காக உருவாக்கப்பட்டது',
    features: [
      {
        title: 'துல்லியமான ஆவண வாசிப்பு',
        desc: 'மருந்து பெயர், அளவு, நேரம் மற்றும் தொடர் பரிசோதனை விவரங்களை அசல் சான்றுடன் பிரித்தெடுக்கிறது.',
        icon: FileSearch,
      },
      {
        title: 'பல மொழி விளக்கம்',
        desc: 'தமிழ், ஆங்கிலம் மற்றும் இந்தியில் முதியவர்களுக்கும் எளிதில் புரியும் விளக்கங்கள்.',
        icon: Globe,
      },
      {
        title: 'குரல் உரையாடல்',
        desc: 'தெளிவான குரல் வாசிப்பு மற்றும் திரையில் எளிய எழுத்து வடிவத்துடன் குரல் உதவி.',
        icon: Volume2,
      },
      {
        title: 'புரிதல் சரிபார்ப்பு',
        desc: 'மருந்து நேரத்தையும் அளவையும் நினைவில் கொள்ள உதவும் அன்பான சரிபார்ப்பு கேள்விகள்.',
        icon: CheckCircle2,
      },
      {
        title: 'பராமரிப்பாளர் சுருக்கம்',
        desc: 'உங்கள் அனுமதியுடன் மட்டுமே குடும்பத்தினருடன் பகிரக்கூடிய எளிய சுருக்கம்.',
        icon: Users,
      },
    ],
    chooseLangTitle: 'உங்கள் விருப்ப மொழியைத் தேர்ந்தெடுக்கவும்',
    chooseLangSubtitle: 'தமிழ், ஆங்கிலம் மற்றும் இந்திக்கு இடையே எப்போது வேண்டுமானாலும் மாறலாம்.',
    safetyBadge: 'பாதுகாப்பு முதன்மை',
    safetyTitle: 'உங்கள் ஆரோக்கியம் முக்கியம். துல்லியம் அதைவிட முக்கியம்.',
    safetyRules: [
      'விளக்கம் உருவாக்கப்படும் முன் பிரித்தெடுக்கப்பட்ட விவரங்களைச் சரிபார்க்கவும்.',
      'ஆவணத்தில் உள்ள அசல் வரிகளுடன் தகவல்களை உறுதிப்படுத்தவும்.',
      'தெளிவற்ற அளவு, உணவு நேரம் அல்லது மருந்து பெயர்களை ஒருபோதும் யூகிக்காது.',
      'தகவல் இல்லாவிட்டால் உடனடியாக உங்கள் மருத்துவரிடம் கேட்க அறிவுறுத்தும்.',
    ],
    finalTitle: 'உங்கள் மருத்துவ வழிமுறைகளை எளிதாகப் புரிந்துகொள்ளத் தொடங்குங்கள்.',
    getStarted: 'தொடங்கவும்',
    trySampleBtn: 'மாதிரி ஆவணத்தை முயற்சிக்கவும்',
  },
  'hi-IN': {
    navHow: 'यह कैसे काम करता है',
    navFeatures: 'विशेषताएँ',
    navSafety: 'सुरक्षा और भरोसा',
    startUnderstanding: 'शुरू करें',
    startShort: 'शुरू करें',
    badge: 'एआई-संचालित स्वास्थ्य सहायक',
    heroTitle1: 'अपनी सेहत को समझें।',
    heroTitle2: 'अपनी भाषा में।',
    heroSubtitle:
      'आपके प्रिस्क्रिप्शन और अस्पताल के निर्देश, एआई और आवाज़ की मदद से सरल भाषा में समझाए गए।',
    seeHowItWorks: 'काम करने का तरीका देखें',
    langList: 'தமிழ் • English • हिंदी',
    trySampleLink: 'सैंपल दस्तावेज़ आज़माएँ →',
    tapGreeting: 'चिट्ठी का अभिवादन सुनने के लिए टैप करें',
    askAnythingShort: 'अपने प्रिस्क्रिप्शन के बारे में पूछें',
    floatReady: 'आपकी दवाइयों के निर्देश तैयार हैं।',
    floatExplaining: 'तमिल, अंग्रेज़ी और हिंदी में सरल व्याख्या',
    floatAskDoc: 'अपने दस्तावेज़ के बारे में कुछ भी पूछें।',
    floatVerified: 'समझ की पुष्टि हो गई!',
    howTitle: 'चिट्ठी कैसे काम करती है',
    howSubtitle: 'मेडिकल कागज़ात से स्पष्ट समझ तक के चार आसान कदम।',
    howSteps: [
      {
        step: '01',
        title: 'दस्तावेज़ अपलोड करें',
        desc: 'अपना प्रिस्क्रिप्शन या डिस्चार्ज समरी (PDF, JPG, या PNG) अपलोड करें।',
        icon: FileText,
      },
      {
        step: '02',
        title: 'निर्देशों की जांच करें',
        desc: 'दवाइयों के नाम, खुराक और समय को मूल दस्तावेज़ के साथ जांचकर पुष्टि करें।',
        icon: FileSearch,
      },
      {
        step: '03',
        title: 'आवाज़ से सवाल पूछें',
        desc: 'हिंदी, तमिल या अंग्रेज़ी में बोलकर सटीक और सरल जवाब सुनें।',
        icon: Mic,
      },
      {
        step: '04',
        title: 'अपनी समझ जांचें',
        desc: 'आसान टीच-बैक सवालों के ज़रिए अपनी दवाइयों के समय और खुराक की पुष्टि करें।',
        icon: CheckCircle2,
      },
    ],
    meetTitle: 'मिलिए उस सहायक से जो आपकी भाषा बोलता है।',
    meetDesc:
      'चिट्ठी जटिल मेडिकल निर्देशों को सरल भाषा में बदलती है, ताकि मरीज़ और बुज़ुर्ग आसानी से समझ सकें।',
    hearIntro: 'चिट्ठी का परिचय सुनें',
    featuresTitle: 'स्पष्टता और आसानी के लिए बनाया गया',
    features: [
      {
        title: 'स्मार्ट दस्तावेज़ रीडिंग',
        desc: 'मूल प्रमाण के साथ दवाई का नाम, खुराक, समय और फॉलो-अप निकालता है।',
        icon: FileSearch,
      },
      {
        title: 'बहुभाषी व्याख्या',
        desc: 'मरीज़ों और बुज़ुर्गों के लिए हिंदी, तमिल और अंग्रेज़ी में सरल और स्पष्ट व्याख्या।',
        icon: Globe,
      },
      {
        title: 'आवाज़ से बातचीत',
        desc: 'स्पष्ट आवाज़ और स्क्रीन पर पढ़ने योग्य टेक्स्ट के साथ वॉयस-फर्स्ट सहायता।',
        icon: Volume2,
      },
      {
        title: 'समझ की पुष्टि',
        desc: 'दवाइयों की सही समझ पक्की करने के लिए सरल और सहयोगी जांच सवाल।',
        icon: CheckCircle2,
      },
      {
        title: 'देखभालकर्ता सारांश',
        desc: 'केवल आपकी स्पष्ट सहमति से परिवार या देखभालकर्ता के लिए साझा करने योग्य सारांश।',
        icon: Users,
      },
    ],
    chooseLangTitle: 'अपनी पसंदीदा भाषा चुनें',
    chooseLangSubtitle: 'किसी भी समय तमिल, अंग्रेज़ी और हिंदी के बीच आसानी से बदलें।',
    safetyBadge: 'सुरक्षा सर्वोपरि',
    safetyTitle: 'आपके निर्देश महत्वपूर्ण हैं। सटीकता उससे भी ज़्यादा।',
    safetyRules: [
      'किसी भी व्याख्या से पहले निकाले गए निर्देशों की समीक्षा करें।',
      'दस्तावेज़ की मूल पंक्तियों से जानकारी की पुष्टि करें।',
      'अस्पष्ट खुराक, खाने का समय या अधूरे दवाई नाम का कभी अनुमान न लगाएँ।',
      'जानकारी न होने पर तुरंत अपने डॉक्टर या अस्पताल से पूछें।',
    ],
    finalTitle: 'आइए, आपके स्वास्थ्य निर्देशों को समझना आसान बनाएँ।',
    getStarted: 'शुरू करें',
    trySampleBtn: 'सैंपल दस्तावेज़ आज़माएँ',
  },
};

export function LandingPage({
  language,
  isSpeaking,
  audioLevel = 0,
  audioBands,
  onSelectLanguage,
  onStartApp,
  onTrySample,
  onPlayGreeting,
}: LandingPageProps) {
  const t = LANDING_STRINGS[language];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-stroke/80 bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-1.5 px-2.5 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-indigo-600 text-white shadow-sm sm:h-9 sm:w-9">
              <Sparkles className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            </div>
            <span className="truncate text-base font-extrabold tracking-tight text-ink sm:text-xl">
              CHITTHI
            </span>
          </div>

          <nav className="hidden items-center gap-6 text-sm font-semibold text-muted lg:flex">
            <a href="#how-it-works" className="inline-flex min-h-[44px] items-center hover:text-ink">
              {t.navHow}
            </a>
            <a href="#features" className="inline-flex min-h-[44px] items-center hover:text-ink">
              {t.navFeatures}
            </a>
            <a href="#safety" className="inline-flex min-h-[44px] items-center hover:text-ink">
              {t.navSafety}
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LanguageSelector language={language} onChange={onSelectLanguage} variant="header" />
            <button
              type="button"
              onClick={onStartApp}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-full bg-primary px-3 text-xs font-semibold text-white shadow-glow transition hover:bg-primary/90 sm:gap-2 sm:px-5 sm:text-sm"
            >
              <span className="hidden sm:inline">{t.startUnderstanding}</span>
              <span className="sm:hidden">{t.startShort}</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* HERO SECTION */}
      <section className="relative overflow-hidden border-b border-stroke/60 bg-gradient-to-b from-indigo-50/70 via-canvas to-canvas py-10 sm:py-16 lg:py-20">
        <div className="pointer-events-none absolute -left-24 top-10 h-96 w-96 rounded-full bg-primary/10 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 top-20 h-96 w-96 rounded-full bg-cyan/20 blur-3xl" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:gap-12">
          {/* Left Column */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="min-w-0"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-white px-3.5 py-1.5 text-xs font-bold text-primary shadow-sm">
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.badge}</span>
            </div>

            <h1 className="mt-5 wrap-anywhere text-2xl font-extrabold leading-[1.16] tracking-tight text-ink sm:text-5xl lg:text-6xl">
              {t.heroTitle1}{' '}
              <span className="bg-gradient-to-r from-primary to-indigo-500 bg-clip-text text-transparent">
                {t.heroTitle2}
              </span>
            </h1>

            <p className="mt-4 max-w-xl wrap-anywhere text-base leading-relaxed text-muted sm:mt-5 sm:text-lg">
              {t.heroSubtitle}
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={onStartApp}
                className="inline-flex min-h-[54px] items-center justify-center gap-2.5 rounded-full bg-primary px-7 text-base font-bold text-white shadow-glow transition hover:-translate-y-0.5 hover:bg-primary/90"
              >
                <span>{t.startUnderstanding}</span>
                <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
              </button>

              <a
                href="#how-it-works"
                className="inline-flex min-h-[54px] items-center justify-center rounded-full border border-stroke bg-white px-7 text-base font-bold text-ink shadow-sm transition hover:border-primary/40"
              >
                {t.seeHowItWorks}
              </a>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-4 text-sm font-semibold text-muted">
              <span>{t.langList}</span>
              <button
                type="button"
                onClick={onTrySample}
                className="inline-flex min-h-[44px] items-center text-primary underline-offset-4 hover:underline"
              >
                {t.trySampleLink}
              </button>
            </div>
          </motion.div>

          {/* Right Column: Large Interactive Robot + Non-Overlapping Cards */}
          <div className="relative flex min-h-[280px] flex-col items-center justify-center sm:min-h-[360px]">
            <ChitthiRobot
              state={isSpeaking ? 'speaking' : 'greeting'}
              size="hero"
              audioLevel={audioLevel}
              audioBands={audioBands}
              onClick={onPlayGreeting}
            />

            <div className="mt-2">
              <VoiceVisualizer
                active={isSpeaking}
                mode="speaking"
                audioLevel={audioLevel}
                audioBands={audioBands}
              />
            </div>

            {/* Responsive stacked preview pills on mobile/tablet/small-laptop so nothing overlaps the robot */}
            <div className="mt-4 grid w-full max-w-md grid-cols-1 gap-2 sm:grid-cols-2 xl:hidden">
              <div className="rounded-2xl border border-stroke bg-white/95 px-3.5 py-2.5 text-center text-xs font-semibold text-ink shadow-soft">
                <span className="inline-flex items-center gap-1.5 text-indigo-600">
                  <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {t.tapGreeting}
                </span>
              </div>
              <div className="rounded-2xl border border-stroke bg-white/95 px-3.5 py-2.5 text-center text-xs font-semibold text-ink shadow-soft">
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <Mic className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  {t.askAnythingShort}
                </span>
              </div>
            </div>

            {/* Floating Card 1 */}
            <motion.div
              animate={{ y: [0, -8, 0] }}
              transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -left-2 top-2 hidden rounded-2xl border border-stroke bg-white/95 px-4 py-3 text-xs font-semibold text-ink shadow-soft backdrop-blur-md xl:block"
            >
              <span className="inline-flex items-center gap-1.5 text-primary">
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                {t.floatReady}
              </span>
            </motion.div>

            {/* Floating Card 2 */}
            <motion.div
              animate={{ y: [0, 8, 0] }}
              transition={{ duration: 4.5, delay: 0.4, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -right-2 top-10 hidden rounded-2xl border border-stroke bg-white/95 px-4 py-3 text-xs font-semibold text-ink shadow-soft backdrop-blur-md xl:block"
            >
              <span className="inline-flex items-center gap-1.5 text-indigo-600">
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t.floatExplaining}
              </span>
            </motion.div>

            {/* Floating Card 3 */}
            <motion.div
              animate={{ y: [0, -6, 0] }}
              transition={{ duration: 5, delay: 0.8, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute bottom-10 -left-2 hidden rounded-2xl border border-stroke bg-white/95 px-4 py-3 text-xs font-semibold text-ink shadow-soft backdrop-blur-md xl:block"
            >
              <span className="inline-flex items-center gap-1.5 text-ink">
                <Mic className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {t.floatAskDoc}
              </span>
            </motion.div>

            {/* Floating Card 4 */}
            <motion.div
              animate={{ y: [0, 7, 0] }}
              transition={{ duration: 4.2, delay: 1.1, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute bottom-6 -right-2 hidden rounded-2xl border border-success/30 bg-emerald-50/95 px-4 py-3 text-xs font-bold text-emerald-800 shadow-soft backdrop-blur-md xl:block"
            >
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                {t.floatVerified}
              </span>
            </motion.div>
          </div>
        </div>
      </section>

      {/* SECTION 1: HOW CHITTHI WORKS */}
      <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="text-center">
          <h2 className="wrap-anywhere text-2xl font-extrabold text-ink sm:text-4xl">{t.howTitle}</h2>
          <p className="mt-2 wrap-anywhere text-base text-muted">{t.howSubtitle}</p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {t.howSteps.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="group min-w-0 rounded-card border border-stroke bg-white p-6 shadow-soft transition-all hover:-translate-y-1 hover:border-primary/40"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold tracking-widest text-primary">
                    {item.step}
                  </span>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-white">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                </div>
                <h3 className="mt-4 wrap-anywhere text-lg font-bold text-ink">{item.title}</h3>
                <p className="mt-2 wrap-anywhere text-sm leading-relaxed text-muted">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: MEET YOUR AI ASSISTANT */}
      <section className="border-y border-stroke/60 bg-white py-16">
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-4 sm:px-6 md:grid-cols-2">
          <div className="flex flex-col items-center justify-center">
            <ChitthiRobot
              state={isSpeaking ? 'speaking' : 'idle'}
              size="hero"
              audioLevel={audioLevel}
              audioBands={audioBands}
              onClick={onPlayGreeting}
            />
            <div className="mt-2">
              <VoiceVisualizer
                active={isSpeaking}
                mode="speaking"
                audioLevel={audioLevel}
                audioBands={audioBands}
              />
            </div>
          </div>
          <div className="min-w-0">
            <h2 className="wrap-anywhere text-2xl font-extrabold text-ink sm:text-4xl">{t.meetTitle}</h2>
            <p className="mt-4 wrap-anywhere text-base leading-relaxed text-muted">{t.meetDesc}</p>
            <button
              type="button"
              onClick={onPlayGreeting}
              className="mt-6 inline-flex min-h-[48px] items-center gap-2 rounded-full border border-primary/30 bg-primary/5 px-6 text-sm font-bold text-primary hover:bg-primary/10"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              <span>{t.hearIntro}</span>
            </button>
          </div>
        </div>
      </section>

      {/* SECTION 3: FEATURES */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="text-center">
          <h2 className="text-3xl font-extrabold text-ink sm:text-4xl">{t.featuresTitle}</h2>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {t.features.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-card border border-stroke bg-white p-6 shadow-soft transition hover:border-primary/35"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-bold text-ink">{feat.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 4: LANGUAGE SUPPORT */}
      <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="rounded-card border border-stroke bg-white p-6 shadow-soft sm:p-8">
          <h2 className="text-center text-2xl font-extrabold text-ink">{t.chooseLangTitle}</h2>
          <p className="mt-1 text-center text-sm text-muted">{t.chooseLangSubtitle}</p>
          <div className="mt-6">
            <LanguageSelector language={language} onChange={onSelectLanguage} />
          </div>
        </div>
      </section>

      {/* SECTION 5: TRUST & SAFETY */}
      <section id="safety" className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <div className="rounded-card border border-primary/20 bg-gradient-to-br from-indigo-50/80 to-white p-6 shadow-soft sm:p-10">
          <div className="flex items-center gap-2.5 text-primary">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            <span className="text-xs font-extrabold uppercase tracking-wider">{t.safetyBadge}</span>
          </div>
          <h2 className="mt-2 wrap-anywhere text-xl font-extrabold text-ink sm:text-3xl">{t.safetyTitle}</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {t.safetyRules.map((rule) => (
              <div
                key={rule}
                className="flex min-w-0 items-start gap-3 rounded-2xl border border-stroke bg-white p-4"
              >
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                <p className="min-w-0 flex-1 wrap-anywhere text-sm font-medium text-ink">{rule}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 6: FINAL CTA */}
      <section className="mx-auto max-w-4xl px-4 py-16 text-center sm:px-6">
        <h2 className="text-3xl font-extrabold text-ink sm:text-4xl">{t.finalTitle}</h2>
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={onStartApp}
            className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-full bg-primary px-8 text-base font-bold text-white shadow-glow hover:bg-primary/90"
          >
            <span>{t.getStarted}</span>
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onTrySample}
            className="inline-flex min-h-[56px] items-center justify-center rounded-full border border-stroke bg-white px-8 text-base font-bold text-ink shadow-sm hover:border-primary/40"
          >
            {t.trySampleBtn}
          </button>
        </div>

        <p className="mt-10 text-xs leading-relaxed text-muted">{UI_NOTICE_TEXT[language]}</p>
      </section>
    </div>
  );
}
