import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowDown, ArrowUpRight, Check, LockKeyhole, ShieldCheck } from 'lucide-react';
import { IsoModel } from '@/components/iso-model';
import styles from './landing.module.css';

export const metadata: Metadata = {
  title: 'Sport po dzwonku. | MosirManager',
  description:
    'Szkolne Orliki, sale i basen po lekcjach dla mieszkańców Lublina. Poznaj MosirManager: rezerwacja i płatność w aplikacji mobilnej, wejście kodem PIN lub QR.',
};

const facilities = [
  {
    name: 'Orlik ul. Husarska',
    kind: 'orlik',
    price: 80,
    access: 'Brama → Zaplecze',
    tag: 'Wejście kodem',
  },
  {
    name: 'Orlik nr 2',
    kind: 'orlik',
    price: 80,
    access: 'Osobne wejście z zewnątrz',
    tag: 'Wejście kodem',
  },
  {
    name: 'Sala gimnastyczna SP A',
    kind: 'hall',
    price: 120,
    access: 'Wejście boczne → Szatnia → Sala',
    tag: 'Wejście ścieżką',
  },
  {
    name: 'Sala gimnastyczna SP B',
    kind: 'hall',
    price: 120,
    access: 'Wejście z obsługą szkoły',
    tag: 'Z obsługą',
  },
  {
    name: 'Basen przyszkolny',
    kind: 'pool',
    price: 60,
    access: 'Wejście z obsługą basenu',
    tag: 'Z obsługą',
  },
] as const;

const safeguards = [
  [
    'Jeden termin, jedna rezerwacja.',
    'Kolizje rozstrzyga baza. Gdy dwie osoby wybiorą tę samą godzinę, termin otrzyma tylko jedna z nich.',
  ],
  [
    'Szkoła zawsze ma pierwszeństwo.',
    'Czas szkolny jest zablokowany dla rezerwacji komercyjnych. Bez wyjątków, także dla operatora.',
  ],
  [
    'Kod dopiero po płatności.',
    'Działa od 10 minut przed startem do końca gry i otwiera tylko zamki na ścieżce danego obiektu.',
  ],
  [
    'Dyspozytor wie, kiedy reagować.',
    'Pięć błędnych prób kodu uruchamia alert. Niska bateria i utrata połączenia również trafiają do operatora.',
  ],
  [
    'Jest też plan na awarię.',
    'Zamek offline? Dyspozytor organizuje wejście: kod serwisowy, gdy urządzenie może go zweryfikować, lub klucz awaryjny.',
  ],
  [
    'Mniej danych, więcej prywatności.',
    'Zgodnie z zasadą minimalizacji RODO zbieramy dane organizatora, bez danych uczestników i danych kart. Płatność w demo jest symulowana.',
  ],
] as const;

function SectionTitle({ number, title }: { number: string; title: string }) {
  return (
    <div className={styles.sectionTitle}>
      <span>{number}</span>
      <h2>{title}</h2>
    </div>
  );
}

export default function Home() {
  return (
    <div className={styles.landing}>
      <a className={styles.skipLink} href="#jak-to-dziala">
        Przejdź do treści
      </a>
      <section className={styles.hero} aria-labelledby="hero-title">
        <nav className={styles.nav} aria-label="Na tej stronie">
          <span className={styles.kicker}>Lublin / Sport po lekcjach</span>
          <div>
            <a href="#jak-to-dziala">Jak to działa</a>
            <a href="#obiekty">Obiekty</a>
            <a href="#demo">
              Demo <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          </div>
        </nav>
        <div className={styles.heroGrid}>
          <div className={styles.heroCopy}>
            <p className={styles.kicker}>Szkoła kończy lekcje. Miasto zaczyna grać.</p>
            <h1 id="hero-title">
              Sport
              <br />
              <em>po dzwonku.</em>
            </h1>
            <p className={styles.lead}>
              Szkolne Orliki, sale i basen po lekcjach. Rezerwacja w minutę, wejście kodem bez
              recepcji — na obiektach samoobsługowych.
            </p>
            <div className={styles.actions}>
              <a className={styles.accentButton} href="#demo">
                Zobacz demo <ArrowDown size={18} aria-hidden="true" />
              </a>
              <Link className={styles.lightLink} href="/login">
                Panel MOSiR i szkół <ArrowUpRight size={18} aria-hidden="true" />
              </Link>
            </div>
            <p className={styles.heroNote}>Jeden obiekt. Twoja ekipa. Wasza godzina.</p>
          </div>
          <div className={styles.heroArt}>
            <span className={styles.artLabel}>01 / Orlik ul. Husarska</span>
            <IsoModel kind="orlik" className={styles.pitch} />
            <div className={styles.ticket} aria-label="Przykładowy bilet demo">
              <div className={styles.ticketTop}>
                <span>Bilet demo / Opłacony</span>
                <Check size={18} aria-hidden="true" />
              </div>
              <strong>Orlik ul. Husarska</strong>
              <p>Wt 19:00–20:00</p>
              <div className={styles.ticketPin}>
                <span>Przykładowy PIN</span>
                <b>741 826</b>
              </div>
              <div className={styles.ticketRoute}>
                <LockKeyhole size={16} aria-hidden="true" /> Brama <span>→</span> Zaplecze
              </div>
            </div>
          </div>
        </div>
        <div className={styles.heroBottom}>
          <span>Szkoła ustala czas</span>
          <span>MOSiR zarządza dostępem</span>
          <span>Mieszkańcy grają</span>
        </div>
      </section>
      <section className={styles.problem} aria-labelledby="problem-title">
        <div>
          <p className="eyebrow">Wspólna przestrzeń. Niewykorzystany potencjał.</p>
          <h2 id="problem-title">
            Po lekcjach
            <br />
            nie musi być pusto.
          </h2>
        </div>
        <div>
          <p>
            Boisko za płotem, sala za zamkniętymi drzwiami. Każda szkoła ma własne zasady: telefon,
            mail, klucz u woźnego. Mieszkaniec nie wie, gdzie i kiedy może zagrać.
          </p>
          <p>
            MosirManager łączy szkolny kalendarz z rezerwacjami mieszkańców. Szkoła zachowuje
            pierwszeństwo, a popołudnia wracają do gry.
          </p>
        </div>
        <div className={styles.pilot}>
          <div>
            <strong>5</strong>
            <span>obiektów w pilotażu</span>
          </div>
          <div>
            <strong>+50%</strong>
            <span>
              cel wykorzystania popołudni
              <br />— założenie pilotażu
            </span>
          </div>
        </div>
      </section>
      <section id="jak-to-dziala" className={styles.section}>
        <SectionTitle number="01" title="Od pomysłu do pierwszego gwizdka." />
        <div className={styles.steps}>
          <article>
            <span className={styles.stepNumber}>01 / WYBIERZ</span>
            <h3>
              Twój obiekt.
              <br />
              Twoja godzina.
            </h3>
            <p>
              W aplikacji mobilnej wybierz Orlik, salę lub basen i wolny termin. Rezerwujesz cały
              obiekt na 1–3 godziny dla swojej ekipy.
            </p>
            <div className={styles.slotExample} aria-label="Przykładowa godzina">
              <span>Wtorek</span>
              <strong>
                19:00 <span>→</span> 20:00
              </strong>
              <span className="status-pill status-free">Przykładowy wolny termin</span>
            </div>
          </article>
          <article>
            <span className={styles.stepNumber}>02 / ZAPŁAĆ</span>
            <h3>
              Kwadrans
              <br />
              na decyzję.
            </h3>
            <p>
              Termin trzymamy przez 15 minut. Płacisz w aplikacji mobilnej za obiekt za godzinę,
              niezależnie od liczby osób. Bez płatności termin wraca do puli.
            </p>
            <div className={styles.timerExample}>
              <strong>15:00</strong>
              <span>Blokada na czas płatności</span>
            </div>
          </article>
          <article>
            <span className={styles.stepNumber}>03 / WEJDŹ</span>
            <h3>
              Jeden kod.
              <br />
              Właściwe drzwi.
            </h3>
            <p>
              PIN lub QR otwiera tylko ścieżkę Twojego obiektu. Działa od 10 minut przed startem do
              końca rezerwacji. Kod udostępnisz znajomym.
            </p>
            <div className={styles.entryArt}>
              <IsoModel kind="entry" />
              <LockKeyhole className={styles.animatedLock} size={30} aria-hidden="true" />
            </div>
          </article>
        </div>
      </section>
      <section className={styles.section}>
        <SectionTitle number="02" title="Trzy role. Jeden wspólny plan." />
        <div className={styles.roles}>
          <article className={styles.resident}>
            <span className={styles.stepNumber}>MIESZKANIEC / MOBILE</span>
            <h3>
              Zbierz ekipę.
              <br />
              Resztę masz w telefonie.
            </h3>
            <p>
              Wybierasz termin, płacisz i odbierasz bilet z PIN-em i QR. Jeden organizator rezerwuje
              obiekt i odpowiada za grupę.
            </p>
            <a href="#demo">
              Poznaj aplikację mieszkańca <ArrowUpRight size={18} aria-hidden="true" />
            </a>
          </article>
          <article>
            <div className={styles.roleArt}>
              <IsoModel kind="school" />
            </div>
            <span className={styles.stepNumber}>SZKOŁA / GOSPODARZ</span>
            <h3>
              Wasz czas
              <br />
              ma pierwszeństwo.
            </h3>
            <p>
              Szkoła ustala blokady i widzi kolizje przed zatwierdzeniem. Dyrektor zarządza
              wyłącznie swoimi obiektami.
            </p>
            <Link href="/school">
              Panel szkoły <ArrowUpRight size={18} aria-hidden="true" />
            </Link>
          </article>
          <article>
            <div className={styles.roleArt}>
              <IsoModel kind="battery" batteryPercent={18} />
            </div>
            <span className={styles.stepNumber}>MOSiR / OPERATOR</span>
            <h3>
              Obiekty pod kontrolą.
              <br />
              Także po godzinach.
            </h3>
            <p>
              Dyspozytor widzi alerty i stan urządzeń. Może otworzyć zamek zdalnie lub wydać czasowy
              kod serwisowy.
            </p>
            <Link href="/admin">
              Panel MOSiR <ArrowUpRight size={18} aria-hidden="true" />
            </Link>
          </article>
        </div>
      </section>
      <section id="obiekty" className={styles.section}>
        <SectionTitle number="03" title="Pięć miejsc, żeby zacząć." />
        <p className={styles.sectionIntro}>
          Dwa Orliki, dwie sale i basen przyszkolny. Cena za godzinę rezerwacji obiektu w pilotażu.
        </p>
        <div className={styles.facilities}>
          {facilities.map((facility) => (
            <article key={facility.name} className={styles.facility}>
              <IsoModel kind={facility.kind} />
              <div className={styles.facilityBody}>
                <span className="status-pill status-neutral">{facility.tag}</span>
                <h3>{facility.name}</h3>
                <p>{facility.access}</p>
                <strong>
                  {facility.price} zł<span> / h</span>
                </strong>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className={styles.section}>
        <SectionTitle number="04" title="Spokojna głowa. Na boisku i poza nim." />
        <div className={styles.safetyIntro}>
          <ShieldCheck size={32} aria-hidden="true" />
          <p>
            Wspólna przestrzeń potrzebuje jasnych zasad. Od pierwszej rezerwacji po plan na
            niedziałający zamek.
          </p>
        </div>
        <div className={styles.safeguards}>
          {safeguards.map(([title, text]) => (
            <article key={title}>
              <Check size={20} aria-hidden="true" />
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section id="demo" className={styles.demo} aria-labelledby="demo-title">
        <div>
          <p className={styles.kicker}>Sprawdź, jak to działa / Wersja hackathonowa</p>
          <h2 id="demo-title">
            Czas otworzyć
            <br />
            <em>szkolne obiekty.</em>
          </h2>
          <p>
            Zarezerwuj i zapłać w aplikacji mobilnej mieszkańca w Expo Go. Otwórz bramę w
            symulatorze i zobacz zdarzenie w panelu MOSiR.
          </p>
          <div className={styles.actions}>
            <Link href="/login" className={styles.accentButton}>
              Otwórz panele <ArrowUpRight size={18} aria-hidden="true" />
            </Link>
            <Link href="/simulator" className={styles.lightLink}>
              Symulator zamków <ArrowUpRight size={18} aria-hidden="true" />
            </Link>
          </div>
        </div>
        <aside>
          <span className={styles.stepNumber}>ZANIM ZACZNIESZ</span>
          <h3>Demo bez zgadywania.</h3>
          <p>
            Konta demo i instrukcję uruchomienia aplikacji mobilnej znajdziesz w README projektu.
          </p>
          <p>Urządzenia i płatności są symulowane. Basen i sala SP B mają wejście z obsługą.</p>
        </aside>
      </section>
      <footer className={styles.footer}>
        <strong>MosirManager</strong>
        <p>Hackathon Sport po dzwonku · MOSiR Lublin × Techni Schools · 2026</p>
        <a href="#hero-title">Wróć na górę ↑</a>
      </footer>
    </div>
  );
}
