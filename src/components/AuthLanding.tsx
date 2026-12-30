import { useState } from 'react';
import { ArrowLeft, BookOpen, CheckSquare, MessageSquareText, FileText } from 'lucide-react';

interface AuthLandingProps {
  onSignIn: () => Promise<void>;
  authError: string | null;
}

const HERO_IMG = '/src/assets/images/hero_madrid_studio_1798528050759.jpg';
const PREP_IMG = '/src/assets/images/card_lesson_prep_1798528051631.jpg';
const CLASS_IMG = '/src/assets/images/card_conversation_class_1798528051712.jpg';

function ImageWithFallback({
  src,
  alt,
  className,
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className={`${className} bg-gradient-to-br from-slate-100 via-slate-50 to-blue-50/60 flex items-center justify-center border border-slate-200`}
      >
        <span className="font-display-es text-lg text-slate-500">{fallbackTitle}</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function AuthLanding({ onSignIn, authError }: AuthLandingProps) {
  const [signingIn, setSigningIn] = useState(false);

  const handleLogin = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900">
      {/* Top Bar Contract: Brand wordmark — 4 concise links — 1 primary action */}
      <header className="sticky top-0 z-30 bg-[#F6F7F9]/90 backdrop-blur-sm border-b border-slate-200/80">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="font-display-es text-xl font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Taller Español
          </a>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#tools" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              ابزارهای مدرس
            </a>
            <a href="#grading" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              تصحیح تکلیف
            </a>
            <a href="#classroom" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              مکالمه و تمرین
            </a>
          </nav>
          <button
            onClick={handleLogin}
            disabled={signingIn}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {signingIn ? 'در حال ورود...' : 'ورود با گوگل'}
          </button>
        </div>
      </header>

      <main id="top" className="max-w-[1200px] mx-auto px-6">
        {/* Hero Split */}
        <section className="py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-slate-500 mb-4">
              دستیار حرفه‌ای آموزش اسپانیایی · منطبق با سطوح A1 تا C1
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold text-slate-900 leading-[1.35] mb-5 [text-wrap:balance]">
              زمان آماده‌سازی کلاس و تصحیح تکلیف‌های اسپانیایی را به چند دقیقه برسانید
            </h1>
            <p className="text-base text-slate-600 leading-[1.85] max-w-[54ch] mb-8">
              میزکار یکپارچه برای مدرسان فارسی‌زبان اسپانیایی: طراحی طرح درس دقیقه‌به‌دقیقه، ساخت برگه تمرین قابل چاپ با کلید پاسخ جداگانه، تصحیح تکلیف با توضیح فارسی و تولید دیالوگ و فلش‌کارت صوتی.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                onClick={handleLogin}
                disabled={signingIn}
                className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{signingIn ? 'در حال اتصال...' : 'ورود و شروع کار'}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
              <a
                href="#tools"
                className="px-4 py-3 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                آشنایی با بخش‌ها
              </a>
            </div>
            {authError && (
              <p className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
                {authError}
              </p>
            )}
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-white h-full min-h-[280px] lg:min-h-[380px]">
              <ImageWithFallback
                src={HERO_IMG}
                alt="میز کار مرتب مدرس زبان اسپانیایی با دفترچه و خودنویس"
                fallbackTitle="Taller Español"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </section>

        {/* Quiet 4-Column Capability Strip */}
        <section id="tools" className="py-12 border-t border-slate-200">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="flex flex-col gap-2">
              <BookOpen className="w-5 h-5 text-[#1D4ED8] mb-1" />
              <h2 className="text-base font-semibold text-slate-900">طرح درس‌ساز دقیق</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                تقسیم‌بندی زمان کلاس، اهداف آموزشی، واژگان کلیدی، نکته گرامری و خلاصه پای تخته.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <FileText className="w-5 h-5 text-[#1D4ED8] mb-1" />
              <h2 className="text-base font-semibold text-slate-900">برگه تمرین قابل چاپ</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                چهارگزینه‌ای، جای خالی، ترجمه و درک مطلب با دکمه پنهان‌کردن کلید پاسخ برای چاپ.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <CheckSquare className="w-5 h-5 text-[#1D4ED8] mb-1" />
              <h2 className="text-base font-semibold text-slate-900">تصحیح سریع تکلیف</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                نمره‌دهی معیارمند، دسته‌بندی خطاها با توضیح فارسی و متن بازخورد آماده ارسال.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <MessageSquareText className="w-5 h-5 text-[#1D4ED8] mb-1" />
              <h2 className="text-base font-semibold text-slate-900">دیالوگ و فلش‌کارت صوتی</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                انتخاب بین لهجه اسپانیا و آمریکای لاتین، ترجمه خط‌به‌خط و پخش تلفظ واقعی.
              </p>
            </div>
          </div>
        </section>

        {/* Editorial 2-Column Showcase */}
        <section id="grading" className="py-12 pb-20 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-8 items-stretch">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="aspect-[4/3] overflow-hidden bg-slate-100">
              <ImageWithFallback
                src={PREP_IMG}
                alt="کارت‌های برنامه‌ریزی درس روی میز مطالعه"
                fallbackTitle="Preparación"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 flex flex-col gap-2">
              <p className="text-xs text-slate-500">آرشیو شخصی · دسترسی روی همه دستگاه‌ها</p>
              <h3 className="text-lg font-semibold text-slate-900">همه طرح درس‌ها و برگه‌ها در یک کتابخانه</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                تمام محتواهایی که می‌سازید همراه با پروفایل زبان‌آموزان و تاریخچه تصحیح تکلیف‌ها در حساب شخصی شما ذخیره می‌شود تا برای کلاس‌های بعدی دوباره از آن‌ها استفاده کنید.
              </p>
            </div>
          </div>

          <div id="classroom" className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="aspect-[4/3] overflow-hidden bg-slate-100">
              <ImageWithFallback
                src={CLASS_IMG}
                alt="حیاط آرام یک کافه مدرن در مادرید"
                fallbackTitle="Conversación"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 flex flex-col gap-2">
              <p className="text-xs text-slate-500">لهجه اسپانیا (ES) · آمریکای لاتین (MX)</p>
              <h3 className="text-lg font-semibold text-slate-900">مکالمه‌های واقعی متناسب با فضای کلاس</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                برای هر جلسه، موقعیت‌های واقعی مثل کافه مادرید، مصاحبه کاری یا سفر بسازید، تلفظ اسپانیایی هر جمله را پخش کنید و کارت‌های مرور واژگان را در اختیار زبان‌آموز قرار دهید.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1200px] mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span className="font-display-es text-sm text-slate-700">Taller Español</span>
          <span>میزکار طراحی‌شده برای مدرسان زبان اسپانیایی</span>
        </div>
      </footer>
    </div>
  );
}
