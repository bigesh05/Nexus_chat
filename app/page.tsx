import Link from "next/link";

export default function Home() {
  return (
    <main className="min-h-screen bg-gray-50 dark:bg-[#020617] text-gray-900 dark:text-gray-100 transition-colors duration-500 overflow-x-hidden selection:bg-emerald-500/30">
      <div className="fixed top-[-20%] left-[-10%] w-[50%] h-[50%] bg-blue-500/20 dark:bg-blue-600/10 blur-[96px] rounded-full pointer-events-none" />
      <div className="fixed bottom-[-10%] right-[-10%] w-[60%] h-[60%] bg-emerald-500/10 dark:bg-emerald-600/10 blur-[96px] rounded-full pointer-events-none" />
      <div className="fixed top-[40%] right-[10%] w-[30%] h-[30%] bg-indigo-500/10 dark:bg-indigo-600/10 blur-[96px] rounded-full pointer-events-none" />

      <nav className="fixed w-full z-50 top-0 left-0 bg-white/50 dark:bg-[#020617]/50 backdrop-blur-md border-b border-gray-200 dark:border-slate-800 transition-colors">
        <div className="max-w-6xl mx-auto px-6 py-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-blue-600 to-emerald-500 flex items-center justify-center shadow-lg">
               <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
            </div>
            <span className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-emerald-500">
              Nexus Chat
            </span>
          </div>
          <div className="flex gap-4 items-center">
             <Link href="/admin" className="hidden sm:block text-sm font-medium text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors">
               Admin Login
             </Link>
             <Link href="/login" className="px-5 py-2 text-sm font-semibold rounded-full border border-gray-300 dark:border-slate-700 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors">
               Sign In
             </Link>
          </div>
        </div>
      </nav>

      <div className="relative z-10 pt-32 pb-20 px-6 max-w-6xl mx-auto space-y-32">
        <section className="text-center space-y-8">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 text-sm font-semibold border border-emerald-200 dark:border-emerald-800/30 mb-4">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            Military-Grade Encryption Active
          </div>
          
          <h1 className="text-5xl sm:text-7xl font-extrabold tracking-tight leading-[1.1]">
            Communicate with <br/>
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-blue-600 via-indigo-500 to-emerald-500">
              Absolute Privacy.
            </span>
          </h1>
          
          <p className="text-lg sm:text-xl text-gray-600 dark:text-gray-400 max-w-2xl mx-auto leading-relaxed">
            Nexus Chat is a secure, isolated 1-on-1 messaging platform built for organizations that demand total data privacy and zero tracking. Stop worrying about who is listening.
          </p>
          
          <div className="flex flex-col sm:flex-row justify-center items-center gap-4 pt-4">
            <Link
              href="/signup"
              className="w-full sm:w-auto px-8 py-4 bg-gray-900 dark:bg-white text-white dark:text-gray-900 font-bold rounded-full transition-transform shadow-xl hover:shadow-2xl hover:scale-105 active:scale-95 text-lg flex items-center justify-center gap-2 group"
            >
              Start Chatting Free
              <svg className="w-5 h-5 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
            </Link>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {[
            { 
              icon: <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>, 
              title: "End-to-End Encrypted", 
              desc: "Every message sent across the Nexus network is encrypted at the source. Not even our servers can read your content." 
            },
            { 
              icon: <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>, 
              title: "Isolated Admin Routing", 
              desc: "Talk to exactly who you need to. Our dedicated 1-on-1 routing ensures no overlapping chat rooms or data leaks." 
            },
            { 
              icon: <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>, 
              title: "Lightning Fast Sync", 
              desc: "Powered by Firebase, your messages drop into the receiver's inbox in milliseconds with real-time typing indicators." 
            },
            { 
              icon: <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>, 
              title: "Secure Media Sharing", 
              desc: "Share images natively. Attachments are securely uploaded to isolated cloud buckets and instantly delivered." 
            },
            { 
              icon: <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>, 
              title: "Zero UI Clutter", 
              desc: "Experience a distraction-free, beautifully crafted glassmorphism interface that adapts to your system's dark mode." 
            },
            { 
              icon: <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>, 
              title: "Anonymous Access", 
              desc: "No social tracking pixels, no intrusive ads, and no data selling. Your account is yours and yours alone." 
            }
          ].map((feature, idx) => (
            <div key={idx} className="bg-white/40 dark:bg-slate-800/40 backdrop-blur-md p-8 rounded-3xl border border-white/60 dark:border-slate-700/50 shadow-lg hover:shadow-xl hover:-translate-y-1 transition-transform duration-300">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-50 to-emerald-50 dark:from-blue-900/20 dark:to-emerald-900/20 flex items-center justify-center text-blue-600 dark:text-emerald-400 mb-6 border border-white/50 dark:border-slate-700/50">
                {feature.icon}
              </div>
              <h3 className="text-xl font-bold mb-3">{feature.title}</h3>
              <p className="text-gray-600 dark:text-gray-400 text-sm leading-relaxed">{feature.desc}</p>
            </div>
          ))}
        </section>

        <section className="flex flex-col md:flex-row items-center gap-16">
          <div className="flex-1 space-y-8">
             <h2 className="text-4xl font-extrabold tracking-tight">Simple. Seamless. <br/><span className="text-emerald-500">Secure.</span></h2>
             <p className="text-lg text-gray-600 dark:text-gray-400">
               Getting started takes less than a minute. Our goal is to get you talking to your support team as safely and quickly as possible.
             </p>
             <ul className="space-y-6">
               {[
                 { num: "01", title: "Instantly Create an Account", text: "Sign up securely with just your email. No phone numbers or external linkages required." },
                 { num: "02", title: "Locate Your Support Tech", text: "Use the built-in directory to search for the specific admin assigned to your case." },
                 { num: "03", title: "Begin Real-Time Chatting", text: "Send text or images inside an isolated pipeline completely hidden from outside viewers." }
               ].map((step, idx) => (
                 <li key={idx} className="flex gap-4">
                   <div className="flex-shrink-0 w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-sm">
                     {step.num}
                   </div>
                   <div>
                     <h4 className="font-bold text-lg mb-1">{step.title}</h4>
                     <p className="text-gray-600 dark:text-gray-400 text-sm">{step.text}</p>
                   </div>
                 </li>
               ))}
             </ul>
          </div>
          <div className="flex-1 w-full relative">
             <div className="absolute inset-0 bg-gradient-to-tr from-blue-500 to-emerald-500 rounded-3xl transform rotate-3 scale-105 opacity-20 blur-md"></div>
             <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-white dark:border-slate-800 rounded-3xl p-6 shadow-2xl relative">
                <div className="flex items-center gap-3 border-b border-gray-100 dark:border-slate-800 pb-4 mb-4">
                   <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-emerald-400 to-blue-500"></div>
                   <div>
                     <div className="w-32 h-4 bg-gray-200 dark:bg-slate-700 rounded-full mb-2"></div>
                     <div className="w-20 h-3 bg-gray-100 dark:bg-slate-800 rounded-full"></div>
                   </div>
                </div>
                <div className="space-y-4">
                   <div className="w-3/4 p-3 bg-gray-100 dark:bg-slate-800 rounded-2xl rounded-tl-none ml-auto">
                     <div className="w-full h-3 bg-gray-300 dark:bg-slate-600 rounded-full mb-2"></div>
                     <div className="w-2/3 h-3 bg-gray-300 dark:bg-slate-600 rounded-full"></div>
                   </div>
                   <div className="w-3/4 p-3 bg-gradient-to-r from-blue-500 to-emerald-500 rounded-2xl rounded-tr-none text-white">
                     <div className="w-full h-3 bg-white/50 rounded-full mb-2"></div>
                     <div className="w-4/5 h-3 bg-white/50 rounded-full"></div>
                   </div>
                </div>
             </div>
          </div>
        </section>

        <section className="text-center bg-white/50 dark:bg-slate-900/50 backdrop-blur-md border border-gray-200 dark:border-slate-800 rounded-[3rem] p-12 sm:p-20 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 via-indigo-500 to-emerald-500"></div>
          <h2 className="text-3xl sm:text-5xl font-extrabold mb-6">Ready to go dark?</h2>
          <p className="text-gray-600 dark:text-gray-400 text-lg mb-10 max-w-xl mx-auto">
            Join the thousands of users protecting their conversations. Sign up for Nexus Chat today and experience secure communication done right.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-4">
            <Link
              href="/signup"
              className="inline-block px-10 py-4 bg-gray-900 dark:bg-white text-white dark:text-gray-900 font-bold rounded-full transition-transform hover:scale-105 shadow-xl text-lg"
            >
              Create Your Account
            </Link>
            <Link
              href="/contact"
              className="inline-block px-10 py-4 bg-white/70 dark:bg-slate-900/60 text-gray-900 dark:text-white font-bold rounded-full border border-gray-200 dark:border-slate-700 transition-transform hover:scale-105 shadow-xl text-lg"
            >
              Contact for Company Setup
            </Link>
          </div>
          <p className="mt-6 text-sm text-gray-500 dark:text-gray-400">
            Already have an account? <Link href="/login" className="text-blue-600 dark:text-blue-400 font-medium hover:underline">Log in</Link>
          </p>
        </section>

      </div>
      <footer className="border-t border-gray-200 dark:border-slate-800 bg-white dark:bg-[#020617] relative z-10 text-center py-8">
         <p className="text-gray-500 dark:text-gray-600 text-sm">
           © {new Date().getFullYear()} Nexus Chat Platform. All rights reserved. System rigorously protected.
         </p>
      </footer>
    </main>
  );
}
