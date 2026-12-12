/**
 * The story of Escape from Tarkov (patch 1.0 and later): its chapters, the choices that decide the ending, the major
 * evidence and what each ending asks for.
 *
 * Written by hand, not built from the wiki like the rest of the game data: the wiki describes the story in prose and
 * dialogue that a script cannot read reliably. Checked on 12 Dec 2026 (patch 1.3.0.2) against several guides that agree
 * with each other; where they did not, the text says so. Each chapter links to its wiki page.
 */
export interface Text {
  sv: string;
  en: string;
}

export const ENDINGS = ['savior', 'survivor', 'debtor', 'fallen'] as const;
export type EndingId = (typeof ENDINGS)[number];

export const isEnding = (value: unknown): value is EndingId => (ENDINGS as readonly unknown[]).includes(value);

export interface StoryOption {
  id: string;
  label: Text;
  /** What happens, in a sentence. */
  result: Text;
  /** The endings that can still be reached after this option. */
  keeps: readonly EndingId[];
  /** A quest whose done mark means this option was taken (the BTR choice is made through quests). */
  quest?: string;
}

export interface StoryDecision {
  id: string;
  question: Text;
  /** It cannot be taken back in the game. */
  final: boolean;
  options: StoryOption[];
  /** The option an ending is better off with, when both keep it. */
  prefer?: Partial<Record<EndingId, string>>;
  /** For these endings `prefer` is not a tip but a warning (the ending is at risk without it). */
  critical?: readonly EndingId[];
  /** Only asked after this answer. */
  after?: { decision: string; option: string };
  why?: Text;
}

export interface StoryEvidence {
  id: string;
  name: string;
  where: Text;
}

export interface StoryChapter {
  id: string;
  /** English name, as in the game and on the wiki. */
  name: string;
  /** The wiki page's title. */
  wiki: string;
  achievement?: string;
  maps: string[];
  about: Text;
  start: Text;
  steps: Text[];
  warnings: Text[];
  evidence: string[];
  decisions: string[];
  /** Not needed for any ending. */
  optional?: boolean;
}

export interface EndingRequirement {
  id: string;
  text: Text;
  /** Checked from the hideout levels when the snapshot has the station. */
  station?: { id: string; level: number };
  /** Checked from the major evidence ticked off. */
  evidence?: number;
}

export interface Ending {
  id: EndingId;
  name: string;
  achievement: string;
  tagline: Text;
  cost: Text;
  route: Text[];
  requirements: EndingRequirement[];
}

export const STORY_CHECKED = '2026-12-12';
export const STORY_CHAPTERS_WIKI = 'Story chapters';
export const STORY_PATCH = '1.3.0.2';
export const WIKI = 'https://escapefromtarkov.fandom.com/wiki/';
export const wikiUrl = (title: string) => WIKI + encodeURIComponent(title.replace(/ /g, '_'));

const both = (sv: string, en: string): Text => ({ sv, en });

export const DECISIONS: StoryDecision[] = [
  {
    id: 'case',
    question: both('Vad gör du med den pansrade väskan från flygplanet?', 'What do you do with the armored case from the plane?'),
    final: true,
    options: [
      {
        id: 'give',
        label: both('Ge väskan till Prapor', 'Give the case to Prapor'),
        result: both(
          '1 500 000 rubel (1 000 000 om du först låtsas att du inte hittat den). I The Ticket hämtar du tillbaka den via Lightkeeper. Survivor kostar 300 miljoner rubel.',
          '1,500,000 roubles (1,000,000 if you first pretend you never found it). In The Ticket you get it back through Lightkeeper. Survivor costs 300 million roubles.',
        ),
        keeps: ENDINGS,
      },
      {
        id: 'keep',
        label: both('Behåll väskan', 'Keep the case'),
        result: both(
          'Prapor −0,7 i anseende (prestationen Just Business). Survivor kostar 500 miljoner rubel och tre uppdrag på 72 timmar, och Fallen kräver mer till Prapor.',
          'Prapor −0.7 standing (the Just Business achievement). Survivor costs 500 million roubles and three tasks in 72 hours, and Fallen asks more for Prapor.',
        ),
        keeps: ENDINGS,
      },
    ],
    prefer: { survivor: 'give', fallen: 'give' },
    why: both(
      'Alla fyra slut går att nå med båda valen; valet avgör vad Survivor och Fallen kostar.',
      'All four endings can be reached either way; the choice sets what Survivor and Fallen cost.',
    ),
  },
  {
    id: 'btr',
    question: both('Vem hjälper du i BTR-questen: BTR-föraren eller Skier?', 'Whom do you help in the BTR quest: the BTR Driver or Skier?'),
    final: true,
    options: [
      {
        id: 'driver',
        label: both('BTR-föraren (The Price of Independence)', 'The BTR Driver (The Price of Independence)'),
        result: both('Håller Savior öppet. Savior kräver 0,4 i anseende hos BTR-föraren.', 'Keeps Savior open. Savior needs 0.4 standing with the BTR Driver.'),
        keeps: ENDINGS,
        quest: 'the-price-of-independence',
      },
      {
        id: 'skier',
        label: both('Skier (Choose Your Friends Wisely)', 'Skier (Choose Your Friends Wisely)'),
        result: both('Savior går inte längre att nå.', 'Savior can no longer be reached.'),
        keeps: ['survivor', 'debtor', 'fallen'],
        quest: 'choose-your-friends-wisely',
      },
    ],
  },
  {
    id: 'arrs',
    question: both(
      'Tryckte du på ARRS-återställningsknappen innan du tog flashminnet?',
      'Did you press the ARRS reset button before taking the flash drive?',
    ),
    final: true,
    options: [
      {
        id: 'pressed',
        label: both('Ja, knappen först', 'Yes, the button first'),
        result: both('Du får beviset ARRS system specifications.', 'You get the ARRS system specifications evidence.'),
        keeps: ENDINGS,
      },
      {
        id: 'missed',
        label: both('Nej, tog flashminnet först', 'No, took the drive first'),
        result: both(
          'Beviset ARRS system specifications är förlorat. Savior kräver då alla andra åtta stora bevis (en guide nämner en andra chans via Kerman).',
          'The ARRS system specifications evidence is lost. Savior then needs all eight other major evidence (one guide mentions a second chance through Kerman).',
        ),
        keeps: ENDINGS,
      },
    ],
    prefer: { savior: 'pressed' },
    critical: ['savior'],
    why: both(
      'Knappen sitter under bordet i serverrummet i Interchanges kraftstation. Bara en spelare per raid kan trycka.',
      'The button is under the table in the server room of the Interchange power station. Only one player per raid can press it.',
    ),
  },
  {
    id: 'kerman',
    question: both('Tar du emot Mr. Kermans erbjudande?', "Do you accept Mr. Kerman's offer?"),
    final: true,
    options: [
      {
        id: 'accept',
        label: both('Ta emot erbjudandet', 'Accept the offer'),
        result: both('Savior, Debtor och Fallen är kvar.', 'Savior, Debtor and Fallen remain.'),
        keeps: ['savior', 'debtor', 'fallen'],
      },
      {
        id: 'refuse',
        label: both('Tacka nej', 'Refuse'),
        result: both('Bara Survivor är kvar: du köper vägen ut av Prapor.', 'Only Survivor remains: you buy your way out from Prapor.'),
        keeps: ['survivor'],
      },
    ],
    why: both(
      'Du får frågan när du kontaktar Kerman med informationen om biljetten (efter att du öppnat väskan och läst RFID-manualen).',
      'You are asked when you contact Kerman with the ticket information (after opening the case and reading the RFID manual).',
    ),
  },
  {
    id: 'dirt',
    question: both('Går du med på att gräva fram smuts om TerraGroup åt Kerman?', 'Do you agree to dig up dirt on TerraGroup for Kerman?'),
    final: true,
    after: { decision: 'kerman', option: 'accept' },
    options: [
      {
        id: 'agree',
        label: both('Ja, leta bevis', 'Yes, look for evidence'),
        result: both('Savior och Debtor är kvar.', 'Savior and Debtor remain.'),
        keeps: ['savior', 'debtor'],
      },
      {
        id: 'refuse',
        label: both('Nej (Enough of Your Games!)', 'No (Enough of Your Games!)'),
        result: both(
          'Bara Fallen är kvar, även om du redan har bevisen. Prapor tar över och ger dig sina hashkoder.',
          'Only Fallen remains, even if you already have the evidence. Prapor takes over and gives you his hash codes.',
        ),
        keeps: ['fallen'],
      },
    ],
  },
  {
    id: 'evidence',
    question: both('Hur många stora bevis lämnar du till Kerman?', 'How many major evidence do you hand to Kerman?'),
    final: true,
    after: { decision: 'dirt', option: 'agree' },
    options: [
      {
        id: 'all',
        label: both('8 av 9 och fortsätt', '8 of 9 and go on'),
        result: both('Savior.', 'Savior.'),
        keeps: ['savior'],
      },
      {
        id: 'stop',
        label: both('Högst 2, sedan vägra (U-Turn)', 'At most 2, then refuse (U-Turn)'),
        result: both('Debtor: Lightkeeper smugglar ut dig i stället.', 'Debtor: Lightkeeper smuggles you out instead.'),
        keeps: ['debtor'],
      },
    ],
    why: both(
      'Stannar du på 3–7 bevis stängs båda sluten. Det är antalet du lämnar in som räknas, inte hur många du har.',
      'Stopping at 3–7 closes both endings. What counts is how many you hand in, not how many you have.',
    ),
  },
];

export const EVIDENCE: StoryEvidence[] = [
  { id: 'item-1156', name: 'Item #1156 specification', where: both('Blue Fire: bilen vid Rus Post, Streets', 'Blue Fire: the Rus Post car, Streets') },
  {
    id: 'kozlov-tape',
    name: 'Audio tape with incriminating evidence',
    where: both('Accidental Witness: rabatten vid Kozlovs gömställe, Shoreline (lyssna på den)', "Accidental Witness: the flower bed at Kozlov's hideout, Shoreline (listen to it)"),
  },
  {
    id: 'labyrinth-report',
    name: 'Labyrinth facility research report',
    where: both('The Labyrinth: avloppsröret vid piren, Shoreline', 'The Labyrinth: the drain pipe by the pier, Shoreline'),
  },
  { id: 'agent-network', name: 'Agent network deployment report', where: both('Batya', 'Batya') },
  { id: 'unheard-1', name: 'The Unheard (1/2)', where: both('The Unheard: Rzhevskys spår', "The Unheard: Rzhevsky's trail") },
  { id: 'unheard-2', name: 'The Unheard (2/2)', where: both('The Unheard: A.P:s kontor, Streets', "The Unheard: A.P.'s office, Streets") },
  {
    id: 'arrs',
    name: 'ARRS system specifications',
    where: both('They Are Already Here: tryck på ARRS-knappen före flashminnet', 'They Are Already Here: press the ARRS button before the flash drive'),
  },
  { id: 'ms-a', name: 'Ms. A. transcript', where: both('Inget kapitel: tre steg på egen hand', 'No chapter: three steps of its own') },
  {
    id: 'cardinal-safe',
    name: 'Cardinal apartment safe',
    where: both('Kassaskåpet bakom tavlan i Cardinal-lägenheten, Streets', 'The safe behind the painting in the Cardinal apartment, Streets'),
  },
];

export const MAJOR_EVIDENCE_NEEDED = 8;
export const DEBTOR_MAX_EVIDENCE = 2;

export const CHAPTERS: StoryChapter[] = [
  {
    id: 'tour',
    name: 'Tour',
    wiki: 'Tour',
    achievement: 'Pathfinder',
    maps: ['ground-zero', 'streets-of-tarkov', 'interchange', 'customs', 'factory', 'woods', 'shoreline', 'reserve', 'lighthouse', 'the-lab'],
    about: both('Första kapitlet: öppnar handlarna och banorna.', 'The first chapter: opens the traders and the maps.'),
    start: both('Börjar med första raiden på Ground Zero. Bara Therapist finns från start.', 'Starts with the first raid on Ground Zero. Only Therapist is there from the start.'),
    steps: [
      both('Fly från Ground Zero via Klimov Street.', 'Escape Ground Zero via Klimov Street.'),
      both('Ge Therapist 250 000 rubel för Streets of Tarkov.', 'Give Therapist 250,000 roubles for Streets of Tarkov.'),
      both('Interchange öppnar Skier och Customs; ge Skier 5 byggmaterial eller verktyg hittade i raid, på en gång.', 'Interchange opens Skier and Customs; give Skier 5 building materials or tools found in raid, all at once.'),
      both('Ge Mechanic 2 vapen hittade i raid: öppnar Prapor och Woods.', 'Give Mechanic 2 weapons found in raid: opens Prapor and Woods.'),
      both('Döda 3 mål på Woods och ta dig ut: öppnar Peacekeeper och Shoreline.', 'Kill 3 targets on Woods and extract: opens Peacekeeper and Shoreline.'),
      both('Använd porttelefonen vid vakttornet nära Terminal på Shoreline.', 'Use the intercom at the watchtower near the Terminal on Shoreline.'),
      both('Ta dig till The Lab med transit och ett TerraGroup Labs-kort och fly genom avloppet.', 'Reach The Lab by transit with a TerraGroup Labs keycard and escape through the sewer.'),
    ],
    warnings: [
      both('Skjut inte vakterna och gå inte fram till Terminal-muren på Shoreline.', 'Do not shoot the guards or approach the Terminal wall on Shoreline.'),
    ],
    evidence: [],
    decisions: [],
  },
  {
    id: 'falling-skies',
    name: 'Falling Skies',
    wiki: 'Falling Skies',
    achievement: 'Man of His Word / Just Business',
    maps: ['woods', 'shoreline'],
    about: both('Det nedskjutna planet och den pansrade väskan. Behövs för The Ticket.', 'The downed plane and the armored case. Needed for The Ticket.'),
    start: both('Hitta det kraschade planet på östra Woods.', 'Find the crashed plane on eastern Woods.'),
    steps: [
      both('Nå lojalitetsnivå 2 hos Prapor och fråga alla fem handlare om planet.', 'Reach loyalty level 2 with Prapor and ask all five traders about the plane.'),
      both('Hämta flashminnet i G-Wagon vid Tunnel-uttaget på Shoreline och ge det till Prapor.', 'Get the flash drive from the G-Wagon by the Tunnel extract on Shoreline and give it to Prapor.'),
      both('Hämta färdskrivaren i planets bakdel och göm den i det förstörda rummet på Fisher’s Island (ge den inte till någon handlare).', "Get the flight recorder from the plane's rear and stash it in the destroyed room on Fisher's Island (do not give it to a trader)."),
      both('Ge Prapor 2 Toolset, 3 Rechargeable battery och 5 Printed circuit board.', 'Give Prapor 2 Toolsets, 3 Rechargeable batteries and 5 Printed circuit boards.'),
      both('Hämta besättningens utskrift och Elektroniks flashminne i Chairman’s house på Shoreline.', "Get the crew transcript and Elektronik's flash drive in the Chairman's house on Shoreline."),
      both('Hämta den pansrade väskan bakom cockpit och bestäm vad du gör med den.', 'Get the armored case behind the cockpit and decide what to do with it.'),
    ],
    warnings: [],
    evidence: [],
    decisions: ['case'],
  },
  {
    id: 'blue-fire',
    name: 'Blue Fire',
    wiki: 'Blue Fire',
    achievement: 'Inferno',
    maps: ['streets-of-tarkov', 'the-lab', 'ground-zero', 'woods', 'interchange', 'lighthouse'],
    about: both('EMP-smällen och Objekt 1156.', 'The EMP blast and Object 1156.'),
    start: both('Läs EMERCOM-flygbladet (fem möjliga platser).', 'Read the EMERCOM leaflet (five possible places).'),
    steps: [
      both('Fråga Mechanic om EMP-smällen.', 'Ask Mechanic about the EMP blast.'),
      both('Hämta enhetsfragmentet på Streets (LexOs eller Chekannaya 13). Ge det till Mechanic för 1 500 000 rubel eller behåll det (Better Served); slutet påverkas inte.', 'Get the device fragment on Streets (LexOs or Chekannaya 13). Give it to Mechanic for 1,500,000 roubles or keep it (Better Served); the ending is not affected.'),
      both('Placera hackningsenheten i serverrummet i The Lab (klart om du gjorde det i Boreas).', 'Plant the hacking device in The Lab server room (done if you did it in Boreas).'),
      both('Hitta lappen om Item #1156 och lyssna på tre band vid Rus Post på Streets.', 'Find the Item #1156 note and listen to three tapes at the Rus Post on Streets.'),
      both('Läs Item #1156 specification i bilen.', 'Read the Item #1156 specification in the car.'),
    ],
    warnings: [],
    evidence: ['item-1156'],
    decisions: [],
  },
  {
    id: 'accidental-witness',
    name: 'Accidental Witness',
    wiki: 'Accidental Witness',
    achievement: 'Pay Your Debt',
    maps: ['customs', 'streets-of-tarkov', 'shoreline'],
    about: both('Sanningen om Kozlov och Anastasia.', 'The truth about Kozlov and Anastasia.'),
    start: both('Hitta den vita, klottrade bilen på gården vid sovsalarna på Customs.', 'Find the white, scribbled-on car in the dorms courtyard on Customs.'),
    steps: [
      both('Läs anteckningarna i Kozlovs rum (sovsal 110), Customs.', "Read the notes in Kozlov's room (dorm room 110), Customs."),
      both('Fråga Skier om Anastasia och läs dokumenten i Zmeisky 3, lgh 7, Streets.', 'Ask Skier about Anastasia and read the documents in Zmeisky 3, apt 7, Streets.'),
      both('Kolla brevlådan vid Chekannaya 13 och leta upp kuriren Pasha på Customs.', 'Check the mailbox at Chekannaya 13 and find courier Pasha on Customs.'),
      both('Läs de tre lapparna i Reshalas bunkhus (nyckeln, eller döda Reshala).', "Read the three notes in Reshala's bunkhouse (the key, or kill Reshala)."),
      both('Lyssna på bandet i rabatten vid Kozlovs gömställe (hus 3, västra byn) på Shoreline.', "Listen to the tape in the flower bed at Kozlov's hideout (house 3, west village) on Shoreline."),
    ],
    warnings: [],
    evidence: ['kozlov-tape'],
    decisions: [],
  },
  {
    id: 'the-labyrinth',
    name: 'The Labyrinth',
    wiki: 'The Labyrinth (story chapter)',
    achievement: 'Theseus',
    maps: ['shoreline', 'the-labyrinth'],
    about: both('Knossos-anläggningen under Shoreline och den saknade BEAR-gruppen.', 'The Knossos facility under Shoreline and the missing BEAR squad.'),
    start: both('Fråga Jaeger om den underjordiska anläggningen och gå med på hans affär.', 'Ask Jaeger about the underground facility and agree to his deal.'),
    steps: [
      both('Hämta två Labrys-kort från Jaeger efter 12–24 timmar.', 'Collect two Labrys keycards from Jaeger after 12–24 hours.'),
      both('Öppna transiten i källaren i hälsoresortens västra flygel med Knossos-nyckeln.', "Open the transit in the health resort west wing's basement with the Knossos key."),
      both('Hitta BEAR-spåren, gruppledaren i tortyrrummet och bandet i observationsrummet.', 'Find the BEAR traces, the squad leader in the torture room and the tape in the observation room.'),
      both('Ge bandet till Jaeger och läs rapporten vid avloppsröret vid piren på Shoreline.', 'Give the tape to Jaeger and read the report at the drain pipe by the pier on Shoreline.'),
    ],
    warnings: [both('Försäkring gäller inte i The Labyrinth.', 'Insurance does not apply in The Labyrinth.')],
    evidence: ['labyrinth-report'],
    decisions: [],
  },
  {
    id: 'batya',
    name: 'Batya',
    wiki: 'Batya',
    achievement: 'This Is All (Not) Coincidence',
    maps: ['customs', 'woods', 'reserve', 'interchange', 'lighthouse'],
    about: both('BEAR-specialgruppen Bogatyrs öde.', 'The fate of the BEAR special forces squad Bogatyr.'),
    start: both('Hitta Bogatyr-märket (Customs, Woods, Reserve eller Lighthouse).', 'Find the Bogatyr patch (Customs, Woods, Reserve or Lighthouse).'),
    steps: [
      both('Läs Voevodas rapport vid Ryabina-utposten på Woods.', "Read Voevoda's report at the Ryabina outpost on Woods."),
      both('Sök igenom utposterna Carousel och Gnezdo på Interchange.', 'Search the Carousel and Gnezdo outposts on Interchange.'),
      both('Hitta Moremans grav på Woods och tillverka hans band på Workbench 1.', "Find Moreman's grave on Woods and craft his tapes at Workbench 1."),
      both('Med Intelligence Center 3: anropa gruppen på 35.70 med koden 27.893.2000 och gör Voevodas uppdrag.', "With Intelligence Center 3: radio the squad on 35.70 with code 27.893.2000 and do Voevoda's tasks."),
      both('Lämna gruppens saker till Lightkeeper på Lighthouse.', "Hand the squad's items to Lightkeeper on Lighthouse."),
    ],
    warnings: [
      both('Skada inte Zryachiy, hans följeslagare eller PMC:er som känner Lightkeeper.', 'Do not harm Zryachiy, his followers or PMCs that know Lightkeeper.'),
    ],
    evidence: ['agent-network'],
    decisions: [],
  },
  {
    id: 'the-unheard',
    name: 'The Unheard',
    wiki: 'The Unheard',
    achievement: 'Trail of Breadcrumbs',
    maps: ['streets-of-tarkov', 'the-lab', 'factory', 'shoreline', 'ground-zero'],
    about: both('Rzhevsky, A.P. och reningen.', 'Rzhevsky, A.P. and the Purification.'),
    start: both('Läs lappen om reningen (Streets, eller Ground Zero från nivå 21).', 'Read the note about the Purification (Streets, or Ground Zero from level 21).'),
    steps: [
      both('Samla dokumenten i The Lab och Factory.', 'Collect the documents in The Lab and Factory.'),
      both('Ta hårddisken ur Rzhevskys tjänstebil vid LexOs och tillverka utskriften i Intelligence Center.', "Take the hard drive from Rzhevsky's service vehicle by LexOs and craft the printout in the Intelligence Center."),
      both('Hämta A.P:s USB i rum 305 på hälsoresorten (Shoreline); Mechanic tar 5 000 000 rubel för dekrypteringen.', "Get A.P.'s USB in room 305 at the health resort (Shoreline); Mechanic takes 5,000,000 roubles for the decryption."),
      both('Tillverka det gröna omprogrammerade kortet och gå in i det dolda rummet i Cardinal-lägenheten på Streets.', 'Craft the green reprogrammed keycard and enter the hidden room in the Cardinal apartment on Streets.'),
      both('Läs de fyra dokumenten på A.P:s kontor.', "Read the four documents in A.P.'s office."),
    ],
    warnings: [
      both('Det blåa och det röda kortet är villospår.', 'The blue and red keycards are false leads.'),
      both('Tillverkning i Intelligence Center avbryts om hideouten blir strömlös.', 'Crafts in the Intelligence Center stop if the hideout loses power.'),
    ],
    evidence: ['unheard-1', 'unheard-2'],
    decisions: [],
  },
  {
    id: 'they-are-already-here',
    name: 'They Are Already Here',
    wiki: 'They Are Already Here',
    achievement: 'Through Another’s Eyes',
    maps: ['customs', 'reserve', 'woods', 'shoreline', 'lighthouse', 'streets-of-tarkov', 'interchange'],
    about: both('Kultisternas verkliga syfte och ARRS-stationen.', "The cultists' true purpose and the ARRS station."),
    start: both('Läs lappen om Världens öga (Customs, Reserve, Woods eller Shoreline).', 'Read the note about the Eye of the World (Customs, Reserve, Woods or Shoreline).'),
    steps: [
      both('Sök igenom tortyrhuset på Lighthouse och offrets lägenhet på Streets.', "Search the torture house on Lighthouse and the victim's apartment on Streets."),
      both('Neutralisera en kultistpräst och markera Världens öga på Lighthouse och Woods.', 'Neutralize a cultist priest and mark the Eye of the World on Lighthouse and Woods.'),
      both('Laga Sordi-tornet på Shoreline (kostar en Toolset) och tillverka Arshavins passerkort.', "Repair the Sordi tower on Shoreline (uses a Toolset) and craft Arshavin's pass."),
      both('Slå på strömmen och kylningen i Interchanges kraftstation och hämta flashminnet och bandet.', 'Restore power and cooling in the Interchange power station and get the flash drive and the tape.'),
      both('Tryck på ARRS-knappen under bordet, ta ARRS-flashminnet och ge det till Mechanic.', 'Press the ARRS button under the table, take the ARRS flash drive and give it to Mechanic.'),
    ],
    warnings: [],
    evidence: ['arrs'],
    decisions: ['arrs'],
  },
  {
    id: 'boreas',
    name: 'Boreas',
    wiki: 'Boreas',
    achievement: 'Cracks in the Ice',
    maps: ['woods', 'lighthouse', 'shoreline', 'icebreaker', 'the-lab'],
    about: both('Isbrytaren och Paradigm Shipping. Öppnar banan Icebreaker.', 'The icebreaker and Paradigm Shipping. Opens the Icebreaker map.'),
    start: both('Plocka en Paradigm Shipping-affisch i raid, eller lyssna på nödsignalen i Intelligence Center 3.', 'Pick up a Paradigm Shipping poster in raid, or check the distress signal in Intelligence Center 3.'),
    steps: [
      both('Laga utrustningen under mobilmasten på Woods och hitta direktivet på Lighthouse.', 'Repair the equipment under the cell tower on Woods and find the directive on Lighthouse.'),
      both('Ordna transport: Prapor (AMG-10-hydraulolja) eller BTR-förarens uppdrag.', "Arrange transport: Prapor (AMG-10 hydraulic fluid) or the BTR Driver's tasks."),
      both('Ta svävaren från Shoreline och rädda kaptenen på isbrytaren.', 'Take the hovercraft from Shoreline and rescue the captain on the icebreaker.'),
      both('Lämna de tre hårddiskarna från C-1 till Mechanic.', 'Hand the three hard drives from C-1 to Mechanic.'),
    ],
    warnings: [both('Utan grön signalraket och euro kommer du inte ut från isbrytaren.', 'Without the green flare and euros you cannot leave the icebreaker.')],
    evidence: [],
    decisions: [],
    optional: true,
  },
  {
    id: 'side',
    name: 'BTR, Fence & Ms. A.',
    wiki: 'The Price of Independence',
    maps: [],
    about: both('Sidouppdrag som Savior behöver.', 'Side tasks that Savior needs.'),
    start: both('Inget eget kapitel: gör dem vid sidan av.', 'Not a chapter of their own: do them on the side.'),
    steps: [
      both('BTR-questen: hjälp BTR-föraren (The Price of Independence), inte Skier.', 'The BTR quest: help the BTR Driver (The Price of Independence), not Skier.'),
      both('Fence: anseende 4,0 eller mer.', 'Fence: standing 4.0 or more.'),
      both('Ms. A. transcript: tre steg utanför kapitlen.', 'Ms. A. transcript: three steps outside the chapters.'),
    ],
    warnings: [],
    evidence: ['ms-a', 'cardinal-safe'],
    decisions: ['btr'],
  },
  {
    id: 'the-ticket',
    name: 'The Ticket',
    wiki: 'The Ticket',
    maps: ['lighthouse', 'interchange', 'the-lab', 'streets-of-tarkov', 'woods', 'reserve', 'shoreline', 'terminal'],
    about: both('Slutkapitlet: vägen ut ur Tarkov och de fyra sluten.', 'The final chapter: the way out of Tarkov and the four endings.'),
    start: both('Bygg Intelligence Center nivå 1 och prata med Mr. Kerman via laptopen där.', 'Build Intelligence Center level 1 and talk to Mr. Kerman through its laptop.'),
    steps: [
      both('Vänta 2–6 timmar, prata med Prapor och rapportera till Kerman.', 'Wait 2–6 hours, talk to Prapor and report back to Kerman.'),
      both('Gav du väskan till Prapor: hämta tillbaka den via Lightkeeper (3 TerraGroup Blue Folders, gul signalraket vid ULTRA och 15 döda på Interchange i samma raid).', 'If you gave the case to Prapor: get it back through Lightkeeper (3 TerraGroup Blue Folders, a yellow flare at ULTRA and 15 kills on Interchange in one raid).'),
      both('Hitta störsändaren i The Lab, tillverka den upplåsta väskan på Workbench 1 och läs RFID-manualen.', 'Find the jammer in The Lab, craft the unlocked case at Workbench 1 and read the RFID manual.'),
      both('Kontakta Kerman med informationen om biljetten: det stora valet.', 'Contact Kerman with the ticket information: the big choice.'),
      both('Följ vägen till ditt slut och ta dig till Terminal via porttelefonen på Shoreline mellan 21:00 och 06:00.', 'Follow the route to your ending and reach the Terminal through the Shoreline intercom between 21:00 and 06:00.'),
    ],
    warnings: [
      both('Går du ut för tidigt nollställs signalraketen och de 15 döda på Interchange.', 'Extracting early resets the flare and the 15 kills on Interchange.'),
      both('Du behöver en ledig specialplats för att ta emot väskan av Lightkeeper.', 'You need a free special slot to accept the case from Lightkeeper.'),
    ],
    evidence: [],
    decisions: ['kerman', 'dirt', 'evidence'],
  },
];

export const ENDING_INFO: Ending[] = [
  {
    id: 'savior',
    name: 'Savior',
    achievement: 'Savior',
    tagline: both('Hjälp Kerman avslöja TerraGroup.', 'Help Kerman expose TerraGroup.'),
    cost: both('Inga rubel, men flest krav: 8 av 9 stora bevis och sidouppdrag.', 'No roubles, but the most requirements: 8 of 9 major evidence and side tasks.'),
    route: [
      both('Ta emot Kermans erbjudande.', "Accept Kerman's offer."),
      both('Gå med på att leta smuts om TerraGroup.', 'Agree to dig up dirt on TerraGroup.'),
      both('Lämna 8 av 9 stora bevis till Kerman.', 'Hand 8 of 9 major evidence to Kerman.'),
      both('Ta Kermans hashkoder via Fence och tillverka kortet; bär Alpha-1 med bevisen genom Terminal.', "Get Kerman's hash codes through Fence and craft the keycard; carry Alpha-1 with the evidence through the Terminal."),
    ],
    requirements: [
      { id: 'evidence', text: both('8 av 9 stora bevis', '8 of 9 major evidence'), evidence: MAJOR_EVIDENCE_NEEDED },
      { id: 'intel3', text: both('Intelligence Center nivå 3', 'Intelligence Center level 3'), station: { id: 'intelligence-center', level: 3 } },
      { id: 'solar1', text: both('Solar power nivå 1', 'Solar power level 1'), station: { id: 'solar-power', level: 1 } },
      { id: 'bitcoin', text: both('40 Physical bitcoin till Mechanic', '40 Physical bitcoin to Mechanic') },
      { id: 'fence', text: both('Fence: anseende 4,0 och hans uppdrag', "Fence: standing 4.0 and his assignments") },
      { id: 'btr', text: both('BTR-föraren: anseende 0,4', 'BTR Driver: standing 0.4') },
      {
        id: 'coop',
        text: both('Co-op-uttag på Woods och Reserve (i PvE: döda PMC:er i stället)', 'Co-op extracts on Woods and Reserve (in PvE: PMC kills instead)'),
      },
      { id: 'alpha', text: both('Alpha-1 från Kerman, med bevisen, genom Terminal', 'Alpha-1 from Kerman, with the evidence, through the Terminal') },
    ],
  },
  {
    id: 'survivor',
    name: 'Survivor',
    achievement: 'Survivor',
    tagline: both('Köp vägen ut av Prapor.', 'Buy your way out from Prapor.'),
    cost: both('300 miljoner rubel om du gav Prapor väskan, annars 500 miljoner.', '300 million roubles if you gave Prapor the case, 500 million otherwise.'),
    route: [
      both('Tacka nej till Kermans erbjudande.', "Refuse Kerman's offer."),
      both('Betala Prapor och hämta hans brev till hamnens kontrollpunkt.', "Pay Prapor and pick up his letter for the port checkpoint."),
      both('Behöll du väskan: gör Prapors tre uppdrag inom 72 timmar, annars förlorar du din Kappa-container.', 'If you kept the case: do Prapor’s three tasks within 72 hours, or you lose your Kappa container.'),
    ],
    requirements: [
      { id: 'money', text: both('300 / 500 miljoner rubel', '300 / 500 million roubles') },
      {
        id: 'tasks',
        text: both('Behöll väskan: SSD från 4 mappar i The Lab, 50 döda på Streets, 4 PMC:er i en raid (72 h)', 'Kept the case: SSD from 4 Lab folders, 50 kills on Streets, 4 PMCs in one raid (72 h)'),
      },
      { id: 'letter', text: both('Prapors brev', "Prapor's letter") },
    ],
  },
  {
    id: 'debtor',
    name: 'Debtor',
    achievement: 'Debtor',
    tagline: both('Vänd om halvvägs och låt Lightkeeper smuggla ut dig.', 'Turn back halfway and let Lightkeeper smuggle you out.'),
    cost: both('Inga rubel: Lightkeepers långa kedja och 1 TerraGroup Blue Folders.', "No roubles: Lightkeeper's long chain and 1 TerraGroup Blue Folders."),
    route: [
      both('Ta emot Kermans erbjudande och gå med på att leta smuts.', "Accept Kerman's offer and agree to dig up dirt."),
      both('Lämna högst 2 stora bevis och vägra sedan fortsätta (U-Turn).', 'Hand in at most 2 major evidence, then refuse to go on (U-Turn).'),
      both('Fråga alla handlare om en väg ut, Lightkeeper sist, och gör hans kedja.', 'Ask every trader about a way out, Lightkeeper last, and do his chain.'),
    ],
    requirements: [
      { id: 'maps', text: both('Topografiska underlag från 5 banor på ett militärt flashminne', 'Topographic intel from 5 maps on a military flash drive') },
      { id: 'woods', text: both('30 döda PMC:er på Woods', '30 PMC kills on Woods') },
      { id: 'tags', text: both('100 PMC-hundbrickor', '100 PMC dogtags') },
      { id: 'amulets', text: both('6 Sacred Amulets till det märkta rummet på Lighthouse (Customs 1, Streets 2, Reserve 3)', '6 Sacred Amulets to the marked room on Lighthouse (Customs 1, Streets 2, Reserve 3)') },
      { id: 'card', text: both('Kortet från Lightkeeper för 1 TerraGroup Blue Folders', 'The keycard from Lightkeeper for 1 TerraGroup Blue Folders') },
    ],
  },
  {
    id: 'fallen',
    name: 'Fallen',
    achievement: 'Fallen',
    tagline: both('Börja med Kerman, men gå tillbaka till Prapor.', 'Start with Kerman, but go back to Prapor.'),
    cost: both('Väskan med farlig last och 1 000 000 dollar till Prapor.', 'The case with dangerous cargo and 1,000,000 dollars to Prapor.'),
    route: [
      both('Ta emot Kermans erbjudande.', "Accept Kerman's offer."),
      both('Vägra leta smuts om TerraGroup (Enough of Your Games!).', 'Refuse to dig up dirt on TerraGroup (Enough of Your Games!).'),
      both('Ge Prapor väskan med farlig last och 1 000 000 dollar; tillverka kortet med hans hashkoder.', 'Give Prapor the case with dangerous cargo and 1,000,000 dollars; craft the keycard with his hash codes.'),
    ],
    requirements: [
      { id: 'dollars', text: both('1 000 000 dollar', '1,000,000 dollars') },
      {
        id: 'kept',
        text: both(
          'Behöll du väskan: också 50 militära elektronikdelar, en Theta-, Epsilon- eller Kappa-container och 40 reparationssatser (guiderna skiljer sig om det gäller alla)',
          'If you kept the case: also 50 military electronics, a Theta, Epsilon or Kappa container and 40 repair kits (the guides differ on whether this applies to everyone)',
        ),
      },
      { id: 'solar1', text: both('Solar power nivå 1', 'Solar power level 1'), station: { id: 'solar-power', level: 1 } },
    ],
  },
];

/** Rules that hold the whole way for these endings. */
export const RULES: { text: Text; endings: readonly EndingId[] }[] = [
  {
    text: both(
      'Skada aldrig Zryachiy, hans följeslagare eller en PMC med Lightkeepers sändare. Då avkodas sändaren och Lightkeeper kan bli stängd resten av wipen.',
      "Never harm Zryachiy, his followers or a PMC carrying Lightkeeper's transmitter. That decodes the transmitter and Lightkeeper can stay closed for the rest of the wipe.",
    ),
    endings: ['savior', 'debtor'],
  },
  {
    text: both(
      'Terminal: porttelefonen på Shoreline mellan 21:00 och 06:00 med ditt slut-kort eller brev. Utrustningen återställs efteråt.',
      'Terminal: the Shoreline intercom between 21:00 and 06:00 with your ending’s keycard or letter. Your gear is restored afterwards.',
    ),
    endings: ENDINGS,
  },
];

