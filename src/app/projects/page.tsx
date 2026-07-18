import Link from "next/link";

export default function Projects() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <section>
        <h1 className="mb-6 text-3xl font-normal">Things I've failed at:</h1>

        <p className="mb-4">I&apos;ve shipped some really bad ideas and built some unneeded tools across the Blockchain Industry.</p>

        <ul className="list-disc space-y-2 pl-6">
          <li>
            <div>
              <h1>Based Gene</h1>
              <p>Based Gene is a pfp-generating platform on the <span><Link href="">Base</Link></span> blockchain. It allowed users to upload their pfp and get back one with a BASED background (Base logo, artistic backgrounds, etc.) and create that Community vibe. Failed woefully — I couldn't sell the idea even to Base KOLs.</p>
              {/* <Link href="" >Check the failure</Link> */}
            </div>
          </li>
          <li>
            <div>
              <h1>Morph Gene</h1>
              <p>Just a photocopy of Based Gene on the <Link href="">Morph</Link> blockchain, which failed as well.</p>
            </div>
          </li>
          <li>
            <div>
              <h1>GenioBud</h1>
              <p>GenioBud is an ads-based AI ecosystem (chats, image generation, ...) I built to revolutionize open-source AI. I actually just paired
                with open models and shipped on Telegram. Failed at user retention and couldn't scale. <span className="text-purple-500 italic font-semibold">I plan to try again anyway</span></p>
              
            </div>
          </li>
          <li>
            <div>
              <h1>PhoenixTap</h1>
              <p>This was a typical replica of the NOTCOIN tap-to-earn game, which we built for the Phoenix Token community members in 2025, but we had to wind down after Telegram changed policies and only allowed GRAM-based projects to launch mini-apps on the platform.
                </p>
            </div>
          </li>
          <li>
            <div>
              <h1>Engage Sprint</h1>
              <p>It was supposed to be a web3 social media booster platform where users could boost their followers organically — no bots, just clean people.
                We got domains even before shipping anything; we later abandoned it midway. Co-founded with my brother <Link href="https://x.com/lunchmancreates">Lunchman</Link>
                </p>
            </div>
          </li>
          <li>
            <div>
              <h1>Ramplify</h1>
              <p>A P2P platform where you could convert fiat into stablecoins directly on the Morph blockchain. Zero hassle. We couldn't scale due to internal reasons.
                Also co-founded with my brother <Link href="https://x.com/lunchmancreates">Lunchman</Link>
              </p>
            </div>
          </li>
        </ul>
        <p className="italic">...and more, which I'll be adding whenever I remember them 😄...</p>
      </section>
      <section className="mt-4">
        <h1 className="mb-6 text-3xl font-normal">Things that worked / are working / in validation</h1>

        <p className="mb-4">This is the list of ongoing bets I'm making in the Blockchain Industry and shipping until the very end of the journey:</p>

        <ul className="list-disc space-y-2 pl-6">
        <li>
            <div>
              <h1 className="font-bold">Phoenix Token</h1>
              <p>This is THE ORDINARY MAN'S TOKEN. The very first AI Meme token; building AI focused community products while keeping the resilence meme culture at the fundamentals. Became one of <Link href="smcdao.com">SMCDAO</Link>'s early projects.<br/> 
                Co-founded with <Link href="https://x.com/DpatientBull">Dpatient Bull</Link>
              </p>
              <Link href="https://phoenix.community">Check here for details</Link>
            </div>
          </li>
          <li>
            <div>
              <h1 className="font-bold">Zuva Network</h1>
              <p>This is the new digital currency being built on the <span className="font-semibold">Open Economy</span>. What do I mean by Open Economy? That will be discussed soon.
             </p>
              <Link href="https://zuva.network">Check here for details</Link>
            </div>
          </li>
          <li>
            <div>
              <h1 className="font-bold">CatCake Token</h1>
              <p>A meme project I took over from a friend I deployed it for, and I'm making it great. No utilities, no roadmap, just community. Everyone loves cakes. Even the cats.
              </p>
              <Link href="https://catcaketoken.com">Check here for details</Link>
            </div>
          </li>
          <li>
            <div>
              <h1 className="font-bold">FireScreener</h1>
              <p>This is the first successful utility product of Phoenix Token, after lots of trials in discovering how to approach our vision.
                It is a token analytics platform offering full coverage of token information (supply, price, burns, charts, security analysis) at the lowest fee in the industry.
              </p>
              <Link href="https://firescreener.com">Check here for details</Link>
            </div>
          </li>
          <li>
            <div>
              <h1 className="font-bold">Pyronix</h1>
              <p>The agentic layer for projects. It's going to be providing data, visibility, reach and expansive engagement for projects directly on social media (X & Telegram for now). Built solely for projects listed on FireScreener.</p>
              <Link href="https://x.com/pyronix_core">Check here for details</Link>
            </div>
          </li>
          <li>
            <div>
              <h1 className="font-bold">Resurgence Foundation</h1>
              <p>The charity arm of $PHT. Empowering Individuals & Communities is our goal. We have completed lots of charitable actions across schools, NGOs and states
                within Nigeria. And this is just the beginning...
              </p>
              <Link href="https://resurgencefoundation.org">Check here for details</Link>
            </div>
          </li>
          <li>
            <div>
              <h1 className="font-bold">Rewards Round</h1>
              <p>Details incoming...</p>
              <Link href="https://x.com/RewardsRound">Check here for details</Link>
            </div>
          </li>
        </ul>
      </section>

    </main>
  );
}
