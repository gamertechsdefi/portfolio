import Image from "next/image";
import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="mb-6 text-3xl font-normal">GAMER 👾 here!</h1>

      <section className="mb-6">
        <Image
          src="/pfp.jpg"
          alt="Photo of Gamer"
          width={400}
          height={400}
          priority
          className="rounded-lg"
        />
      </section>

      <p className="mb-4">
        Hello! I&apos;m a developer who ships things in the Blockchain Industry.
      </p>

      <p className="mb-4">
        I&apos;m passionate about technology, deep thinking, and great culture. I've bet on enough stupid ideas to be getting closer to
       some tested-to-be-right ones. I am a Christian and I love listening to gospels and chants alot.
      </p>
      <p className="mb-4">
        I was a Graphics Designer before deciding to change my bets to development, as I loved creating and manipulating things. I worked at
        <span className="flex gap-2">
          <Link href="https://x.com/FEGtoken"> FEG token, </Link>
          <Link href="https://x.com/DefiTigerToken">Defi Tiger Token, </Link>
          <Link href="https://x.com/PitbullToken">& PitBull Token</Link>
        </span>
        and many more during those days.
      </p>

      {/* <p>I plan to go deeply into hardware as I scale current companies.</p> */}


      <p className="mb-8">You can:</p>

      <ul className="mb-8 list-disc space-y-2 pl-6">
        <li>
          <a href="mailto:gamertechs.defi@gmail.com">Email me</a>
        </li>
         <li>
          <Link href="/listenings">Check out what I listen to</Link>
        </li>
        <li>
          <a href="/projects">View a list of my failures and pending progresses</a>
        </li>
      </ul>

      <p>Thank you!</p>
    </main>
  );
}
