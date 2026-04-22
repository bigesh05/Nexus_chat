"use client";

import Link from "next/link";
import { useState } from "react";

type FormState = {
  companyName: string;
  companyId: string;
  contactName: string;
  contactEmail: string;
  teamSize: string;
  message: string;
};

const initialForm: FormState = {
  companyName: "",
  companyId: "",
  contactName: "",
  contactEmail: "",
  teamSize: "",
  message: "",
};

const FORMSPREE_ENDPOINT = "https://formspree.io/f/mdaypkjw";

export default function ContactPage() {
  const [form, setForm] = useState<FormState>(initialForm);
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [error, setError] = useState("");

  const updateField = (field: keyof FormState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus("submitting");
    setError("");

    try {
      const response = await fetch(FORMSPREE_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          companyName: form.companyName,
          companyId: form.companyId.trim().toLowerCase(),
          contactName: form.contactName,
          contactEmail: form.contactEmail,
          teamSize: form.teamSize,
          message: form.message,
          source: "Nexus Chat company setup form",
          subject: `Company setup request from ${form.companyName}`,
        }),
      });

      if (!response.ok) {
        throw new Error("Unable to send request right now.");
      }

      setForm(initialForm);
      setStatus("success");
    } catch (submissionError) {
      setStatus("error");
      setError(submissionError instanceof Error ? submissionError.message : "Unable to send request right now.");
    }
  };

  return (
    <main className="min-h-screen bg-gray-50 dark:bg-[#020617] text-gray-900 dark:text-gray-100 transition-colors duration-500 overflow-x-hidden selection:bg-emerald-500/30">
      <div className="fixed top-[-20%] left-[-10%] w-[50%] h-[50%] bg-blue-500/20 dark:bg-blue-600/10 blur-[96px] rounded-full pointer-events-none" />
      <div className="fixed bottom-[-10%] right-[-10%] w-[60%] h-[60%] bg-emerald-500/10 dark:bg-emerald-600/10 blur-[96px] rounded-full pointer-events-none" />

      <div className="relative z-10 max-w-5xl mx-auto px-6 py-10 sm:py-16">
        <div className="mb-10 flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
            Back to Home
          </Link>
          <Link href="/admin" className="text-sm font-semibold px-4 py-2 rounded-full border border-gray-300 dark:border-slate-700 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors">
            Admin Login
          </Link>
        </div>

        <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr] items-start">
          <section className="space-y-6">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 text-sm font-semibold border border-emerald-200 dark:border-emerald-800/30">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Company Onboarding Request
            </div>

            <div className="space-y-4">
              <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.05]">
                Set up your <span className="bg-clip-text text-transparent bg-gradient-to-r from-blue-600 via-indigo-500 to-emerald-500">company admin login</span>
              </h1>
              <p className="text-lg text-gray-600 dark:text-gray-400 max-w-2xl leading-relaxed">
                Tell us about your organization and the company ID you want to use. We will review the request, create your admin credentials, and help you get your secure support workspace ready.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {[
                {
                  title: "Dedicated Company ID",
                  text: "Reserve the company name or ID your users will enter when they request access.",
                },
                {
                  title: "Admin Credentials Created By Us",
                  text: "Your company admin accounts are provisioned through our onboarding process, not open signup.",
                },
                {
                  title: "Private Customer Communication",
                  text: "Handle multiple customer requests and conversations from one controlled admin workspace.",
                },
                {
                  title: "Scalable Setup",
                  text: "Start with one admin now and expand later as your company support team grows.",
                },
              ].map((item) => (
                <div key={item.title} className="rounded-3xl border border-white/60 dark:border-slate-700/50 bg-white/50 dark:bg-slate-900/40 backdrop-blur-md p-5 shadow-lg">
                  <p className="text-base font-bold mb-2">{item.title}</p>
                  <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">{item.text}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[2rem] border border-gray-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 backdrop-blur-md p-6 sm:p-8 shadow-2xl">
            <div className="mb-6">
              <h2 className="text-2xl font-bold">Request Company Setup</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">
                Share your company details and we will contact you about creating your admin login.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1.5">Company Name</label>
                <input
                  type="text"
                  value={form.companyName}
                  onChange={(event) => updateField("companyName", event.target.value)}
                  placeholder="Acme Support"
                  className="w-full p-3 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1.5">Preferred Company ID</label>
                <input
                  type="text"
                  value={form.companyId}
                  onChange={(event) => updateField("companyId", event.target.value)}
                  placeholder="acme"
                  className="w-full p-3 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500"
                  required
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium mb-1.5">Contact Name</label>
                  <input
                    type="text"
                    value={form.contactName}
                    onChange={(event) => updateField("contactName", event.target.value)}
                    placeholder="Jane Smith"
                    className="w-full p-3 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1.5">Work Email</label>
                  <input
                    type="email"
                    value={form.contactEmail}
                    onChange={(event) => updateField("contactEmail", event.target.value)}
                    placeholder="jane@acme.com"
                    className="w-full p-3 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1.5">Estimated Team Size</label>
                <select
                  value={form.teamSize}
                  onChange={(event) => updateField("teamSize", event.target.value)}
                  className="w-full p-3 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all text-gray-900 dark:text-white"
                  required
                >
                  <option value="">Select a range</option>
                  <option value="1-5">1-5</option>
                  <option value="6-20">6-20</option>
                  <option value="21-50">21-50</option>
                  <option value="51-200">51-200</option>
                  <option value="200+">200+</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1.5">What do you need from Nexus Chat?</label>
                <textarea
                  value={form.message}
                  onChange={(event) => updateField("message", event.target.value)}
                  placeholder="Tell us about your company, support use case, or any special onboarding requirements."
                  rows={5}
                  className="w-full p-3 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500 resize-none"
                  required
                />
              </div>

              {status === "success" && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50 dark:bg-emerald-900/20 p-3 text-sm text-emerald-700 dark:text-emerald-300">
                  Your request has been sent. We will review your company setup details and contact you soon.
                </div>
              )}

              {status === "error" && (
                <div className="rounded-xl border border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-red-900/20 p-3 text-sm text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={status === "submitting"}
                className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-semibold py-3 rounded-xl transition-all shadow-md hover:shadow-blue-500/25 disabled:opacity-60"
              >
                {status === "submitting" ? "Sending Request..." : "Send Company Setup Request"}
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
