import React from 'react';
import { Link } from 'react-router-dom';
import { FileVideo, Mic, MessageCircle, Receipt, Mail } from 'lucide-react';
import MarketingLayout from '../MarketingLayout';
import TracingBeam from '../TracingBeam';
import { Reveal } from '../motion';

// Small artefacts from a normal week, drawn as the things they are.
const Chat = ({ from, text, time, mine }) => (
  <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
    <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] leading-snug ${mine ? 'bg-ink text-white rounded-br-md' : 'bg-paper-2 text-ink rounded-bl-md'}`}>
      {!mine && <div className="text-[12.5px] text-mute mb-0.5">{from}</div>}
      {text}
      <div className={`text-[11.5px] mt-1 text-right ${mine ? 'text-white/50' : 'text-faint'}`}>{time}</div>
    </div>
  </div>
);

const Artefact = ({ icon: Icon, children }) => (
  <div className="rounded-2xl border border-line bg-white p-4 sm:p-5">
    <div className="flex gap-3">
      <Icon className="w-5 h-5 text-mute shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  </div>
);

const WEEK = [
  {
    day: 'Monday',
    title: 'The brief arrives in a group chat.',
    body: 'Forty messages later, the actual ask is somewhere between a meme and a voice note. Your manager screenshots it and forwards it to the editor.',
    art: (
      <div className="space-y-2">
        <Chat from="Meera, Brew & Co." text="Hey! Need the Saturday reel by Thursday pls 🙏 same vibe as last time but warmer" time="9:12" />
        <Chat from="Meera, Brew & Co." text="Oh and the new logo. I'll send it" time="9:13" />
        <Chat mine text="On it. Which logo file?" time="9:40" />
      </div>
    )
  },
  {
    day: 'Tuesday',
    title: 'Two editors start the same task.',
    body: 'Nobody marked it as taken, so it got picked up twice. One of them finds out at lunch.',
    art: (
      <Artefact icon={MessageCircle}>
        <p className="text-[15px]"><span className="font-medium">Rahul:</span> wait are you also on the Brew reel?</p>
        <p className="text-[15px] mt-1"><span className="font-medium">Jay:</span> since 10am yeah 😐</p>
      </Artefact>
    )
  },
  {
    day: 'Wednesday',
    title: 'v1 goes out as a download link.',
    body: 'The client watches it on their phone between meetings. The link expires on Friday. Nobody knows which version they actually watched.',
    art: (
      <Artefact icon={FileVideo}>
        <p className="font-mono text-[14px] break-all">saturday_spot_FINAL.mp4</p>
        <p className="text-[13.5px] text-mute mt-1">48 MB, expires in 2 days</p>
      </Artefact>
    )
  },
  {
    day: 'Thursday',
    title: 'Feedback comes back in three places.',
    body: 'A voice note, an email with a screenshot, and a "small thing" in the chat. "The bit near the start" could be any of nine shots.',
    art: (
      <div className="space-y-2">
        <Artefact icon={Mic}>
          <div className="flex items-center gap-3">
            <div className="flex-1 h-6 flex items-center gap-[3px]" aria-hidden="true">
              {[6, 14, 9, 18, 12, 20, 8, 15, 11, 17, 7, 13, 19, 10, 16, 6, 12, 9].map((h, i) => (
                <span key={i} className="w-[3px] rounded-full bg-ink/35" style={{ height: h }} />
              ))}
            </div>
            <span className="text-[13px] text-mute tabular-nums">1:47</span>
          </div>
        </Artefact>
        <Artefact icon={Mail}>
          <p className="text-[15px]">"Can the bit near the start be shorter? And the colour feels off."</p>
        </Artefact>
      </div>
    )
  },
  {
    day: 'Friday',
    title: 'Revision five goes out for free.',
    body: 'The contract said two rounds. Nobody counted, so nobody billed. Multiply by every client, every month.',
    art: (
      <Artefact icon={Receipt}>
        <div className="flex justify-between text-[15px]"><span>Included revisions</span><span className="tabular-nums">2</span></div>
        <div className="flex justify-between text-[15px] mt-1"><span>Revisions delivered</span><span className="tabular-nums">5</span></div>
        <div className="flex justify-between text-[15px] mt-2 pt-2 border-t border-line font-medium"><span>Billed for the extra three</span><span className="text-signal-600 tabular-nums">₹0</span></div>
      </Artefact>
    )
  }
];

export const ProblemPage = () => (
  <MarketingLayout>
    <section className="pt-[140px] sm:pt-[180px] pb-16 sm:pb-24">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <h1 className="mk-display text-[clamp(44px,7.6vw,112px)] max-w-[14ch]">
          A thirty-second reel shouldn't take a week of messages.
        </h1>
        <p className="mk-lede text-mute mt-8">
          Most small studios run on group chats, shared drives and memory. It works until you have six clients and four editors. This is one reel's week.
        </p>
      </div>
    </section>

    <section className="pb-24 sm:pb-36">
      <div className="mx-auto max-w-[1040px] px-5 sm:px-8">
        <TracingBeam>
          <ol className="space-y-20 sm:space-y-28">
            {WEEK.map((d) => (
              <li key={d.day} className="grid md:grid-cols-[1fr_1fr] gap-6 md:gap-12 items-start">
                <div>
                  <div className="text-[15px] font-medium text-signal-600">{d.day}</div>
                  <h2 className="mk-h3 mt-2 text-[clamp(26px,3vw,36px)]">{d.title}</h2>
                  <p className="mk-body text-mute mt-3">{d.body}</p>
                </div>
                <Reveal y={16}>{d.art}</Reveal>
              </li>
            ))}
          </ol>
        </TracingBeam>
      </div>
    </section>

    <section data-nav-dark className="bg-suite text-white py-24 sm:py-36">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8 grid lg:grid-cols-[1.1fr_1fr] gap-12 lg:gap-20 items-end">
        <Reveal>
          <h2 className="mk-h2 max-w-[13ch]">None of it is anyone's fault. It's the setup.</h2>
        </Reveal>
        <Reveal delay={0.1}>
          <p className="mk-body text-white/65">
            The work is good. What leaks is the space between people: who owns a task, which cut is current, what the client actually said, and how many rounds they've had. Velnox is built for that space.
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            <Link to="/solution" className="mk-btn mk-btn-light">See how Velnox fixes it</Link>
            <Link to="/signup" className="mk-btn mk-btn-ghost-dark">Start free</Link>
          </div>
        </Reveal>
      </div>
    </section>
  </MarketingLayout>
);

export default ProblemPage;
