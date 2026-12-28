import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service | DaVinci Dental",
  description: "Terms of Service for the DaVinci Dental Patient Mobile Application and Portal.",
};

export default function TermsOfServicePage() {
  return (
    <main className="min-h-screen bg-[#FAF8F4] text-[#111110] px-6 py-12">
      <div className="max-w-3xl mx-auto bg-white border border-[#E1DDD6] rounded-xl p-8 space-y-6">
        <header className="border-b border-[#E1DDD6] pb-4">
          <p className="text-xs uppercase tracking-[0.18em] text-[#9B7C44] font-semibold">
            DaVinci Dental Clinics
          </p>
          <h1 className="font-heading text-3xl uppercase tracking-[0.06em] mt-1">
            Terms of Service
          </h1>
          <p className="text-sm text-[#57534A] mt-1">
            Last updated: December 2026
          </p>
        </header>

        <section className="space-y-2 text-sm leading-relaxed text-[#57534A]">
          <h2 className="text-base font-semibold text-[#111110]">1. Acceptance of Terms</h2>
          <p>
            By creating or linking a DaVinci Dental patient account, you agree to these Terms of
            Service and our Privacy Policy.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#57534A]">
          <h2 className="text-base font-semibold text-[#111110]">2. Appointments & Cancellations</h2>
          <p>
            Appointments booked via the mobile app are subject to clinic confirmation and branch
            availability. Please reschedule or cancel appointments in advance so our clinical
            team can accommodate other patients.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#57534A]">
          <h2 className="text-base font-semibold text-[#111110]">3. Medical Records & Prescriptions</h2>
          <p>
            Prescriptions, treatment plans, and clinical records shown in the app are issued by
            licensed DaVinci Dental clinicians and are read-only for patients. The mobile app
            does not replace emergency medical or dental care.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#57534A]">
          <h2 className="text-base font-semibold text-[#111110]">4. Account Security</h2>
          <p>
            You are responsible for keeping your password and verification codes confidential.
            Notify the clinic immediately if you suspect unauthorized access to your account.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#57534A]">
          <h2 className="text-base font-semibold text-[#111110]">5. Contact</h2>
          <p>
            Questions regarding these terms may be sent to{" "}
            <a href="mailto:info@davincidental.pk" className="text-[#9B7C44] underline">
              info@davincidental.pk
            </a>
            .
          </p>
        </section>
      </div>
    </main>
  );
}
