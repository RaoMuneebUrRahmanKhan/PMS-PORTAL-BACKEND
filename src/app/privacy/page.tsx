import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy | DaVinci Dental",
  description: "Privacy Policy for the DaVinci Dental Patient Mobile Application and Portal.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-[#FAF8F4] text-[#111110] px-6 py-12">
      <div className="max-w-3xl mx-auto bg-white border border-[#E1DDD6] rounded-xl p-8 space-y-6">
        <header className="border-b border-[#E1DDD6] pb-4">
          <p className="text-xs uppercase tracking-[0.18em] text-[#9B7C44] font-semibold">
            DaVinci Dental Clinics
          </p>
          <h1 className="font-heading text-3xl uppercase tracking-[0.06em] mt-1">
            Privacy Policy
          </h1>
          <p className="text-sm text-[#57534A] mt-1">
            Last updated: December 2026
          </p>
        </header>

        <section className="space-y-2 text-sm leading-relaxed text-[#57534A]">
          <h2 className="text-base font-semibold text-[#111110]">1. Information We Collect</h2>
          <p>
            When you use the DaVinci Dental Patient Mobile Application, we process personal
            identification and contact information (name, phone number, email, date of birth,
            address, and emergency contacts) together with clinical records created during your
            visits (appointments, consultations, prescriptions, treatment plans, dental reports,
            and invoices).
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#57534A]">
          <h2 className="text-base font-semibold text-[#111110]">2. How We Use Your Data</h2>
          <p>
            Your data is used strictly to deliver dental care, schedule and manage appointments
            across DaVinci Dental branches, provide access to prescriptions and medical reports,
            send appointment reminders, process billing, and respond to feedback or support
            requests. We do not sell patient information to third parties.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#57534A]">
          <h2 className="text-base font-semibold text-[#111110]">3. Data Security & Storage</h2>
          <p>
            All communications are encrypted over HTTPS. Passwords are hashed using bcrypt,
            authentication tokens are stored encrypted on your device, and medical documents
            (X-rays, scans, and PDFs) are stored in private buckets accessible only via
            short-lived signed URLs after server-side patient ownership verification.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#57534A]">
          <h2 className="text-base font-semibold text-[#111110]">4. Account Deletion & Retention</h2>
          <p>
            You may permanently delete your mobile app account at any time inside the app under{" "}
            <strong>Profile → Delete Account</strong>. Deleting your mobile account revokes all
            active sessions, disables push notifications, and removes your login credentials.
            Underlying clinical records are retained only as required by applicable medical
            record-keeping laws.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#57534A]">
          <h2 className="text-base font-semibold text-[#111110]">5. Contact Us</h2>
          <p>
            For privacy requests or questions, contact DaVinci Dental Clinics at{" "}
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
