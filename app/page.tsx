import type { Viewport } from "next";
import Link from "next/link";
import Script from "next/script";
import "./styles.css";

export const viewport: Viewport = {
  themeColor: "#173d22",
};

export default function HomePage() {
  return (
    <>
      <div className="ll-ticker" aria-label="Lunch Leaf — Wrapped with Love">
        <div className="ll-ticker-track">
          {[0, 1].map((group) => (
            <div
              key={group}
              className="ll-ticker-group"
              aria-hidden={group === 1 ? "true" : undefined}
            >
              {[0, 1, 2, 3, 4, 5].map((item) => (
                <span key={item} className="ll-ticker-item">
                  <svg
                    className="ll-ticker-leaf"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M17 8C8 10 5.9 16.17 3.82 21.34l1.89.66.95-2.3c.48.17.98.3 1.34.3C19 20 22 3 22 3c-1 2-8 2.25-13 3.25S2 11.5 2 13.5s1.75 3.75 1.75 3.75C7 8 17 8 17 8Z"
                      fill="currentColor"
                    />
                  </svg>
                  <strong className="ll-ticker-brand">Lunch Leaf</strong>
                  <span className="ll-ticker-sep" aria-hidden="true">•</span>
                  <span className="ll-ticker-tagline">Wrapped with Love</span>
                  <span className="ll-ticker-sep" aria-hidden="true">•</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <header className="site-header">
        <a className="brand" href="#home" aria-label="Lunch Leaf home">
          <img
            src="/assets/lunch-leaf-logo.webp"
            alt="Lunch Leaf — Wrapped with Love"
          />
        </a>
        <button
          className="mobile-menu"
          id="mobileMenu"
          aria-label="Open navigation"
          type="button"
        >
          ☰
        </button>
        <nav id="mainNav">
          <a href="#menu">Our menu</a>
          <a href="#experience">Home dining</a>
          <a href="#story">Our story</a>
          <a href="#contact">Contact</a>
        </nav>
        <div className="header-actions">
          <button
            className="icon-button basket-button"
            id="cartButton"
            aria-label="Open basket"
            type="button"
          >
            ♧ <span id="cartCount">0</span>
          </button>
          <Link
            href="/login"
            className="button button-outline button-small"
          >
            Sign in
          </Link>
          <button id="loginButton" type="button" hidden aria-hidden="true" />
        </div>
      </header>

      <main>
        <section className="hero section-wrap" id="home">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="eyebrow-line" /> HOMEMADE KERALA GOODNESS
            </div>
            <h1>
              A little taste of<br />
              <em>home,</em> wherever<br />
              you are.
            </h1>
            <p className="hero-lede">
              Traditional Kerala meals, lovingly prepared and wrapped in fresh
              banana leaves. Order a meal or come home for a dining experience.
            </p>
            <div className="hero-cta">
              <a className="button button-primary" href="#menu">
                Explore the menu <span>↗</span>
              </a>
              <a className="button button-text" href="#experience">
                Book home dining <span>→</span>
              </a>
            </div>
            <div className="hero-proof">
              <div className="proof-icon">✦</div>
              <div>
                <strong>Made fresh, served with love</strong>
                <small>Homemade Kerala Pothichoru</small>
              </div>
            </div>
          </div>
          <div className="hero-visual">
            <div className="hero-image-frame">
              <img
                src="/assets/host-table.webp"
                alt="Lunch Leaf host with a banana-leaf meal and branded bag"
              />
            </div>
            <div className="hero-stamp">
              <span>GOOD FOOD</span>
              <b>♥</b>
              <span>GOOD MOOD</span>
            </div>
            <div className="hero-caption">
              <span className="caption-dot" /> A warm welcome at our table
            </div>
          </div>
          <div className="leaf-decoration leaf-one">✦</div>
        </section>

        <section className="promise-strip">
          <div>✧ Freshly prepared</div>
          <span>✦</span>
          <div>Banana-leaf wrapped</div>
          <span>✦</span>
          <div>Kerala tradition</div>
          <span>✦</span>
          <div>Wrapped with love</div>
        </section>

        <section className="section-wrap menu-section" id="menu">
          <div className="section-heading">
            <div>
              <div className="eyebrow">A MENU MADE WITH HEART</div>
              <h2>
                From our kitchen<br />
                <em>to your table.</em>
              </h2>
            </div>
            <p>
              Simple, soulful Kerala favourites. Choose your meal, add it to
              your basket, and send us your order request.
            </p>
          </div>
          <div className="menu-layout">
            <div className="menu-cards" id="productGrid">
              <article className="product-card">
                <div className="product-image">
                  <img
                    src="/assets/banana-leaf-meal.webp"
                    alt="Kerala banana-leaf meal"
                  />
                  <span className="food-tag">VEGETARIAN</span>
                </div>
                <div className="product-info">
                  <div className="product-title-row">
                    <h3>Veg Meal</h3>
                    <b>₹80</b>
                  </div>
                  <p>
                    A comforting Kerala-style meal with rice and homely sides.
                  </p>
                  <button className="add-button" data-add="veg" type="button">
                    Add to basket <span>＋</span>
                  </button>
                </div>
              </article>

              <article className="product-card">
                <div className="product-image image-alt">
                  <img
                    src="/assets/menu-poster.webp"
                    alt="Lunch Leaf menu selection"
                  />
                  <span className="food-tag">NON-VEG</span>
                </div>
                <div className="product-info">
                  <div className="product-title-row">
                    <h3>Non-Veg Meal</h3>
                    <b>₹110</b>
                  </div>
                  <p>
                    A hearty meal with traditional Kerala non-vegetarian sides.
                  </p>
                  <button
                    className="add-button"
                    data-add="nonveg"
                    type="button"
                  >
                    Add to basket <span>＋</span>
                  </button>
                </div>
              </article>

              <article className="product-card">
                <div className="product-image image-leaf">
                  <img
                    src="/assets/banana-leaf-meal.webp"
                    alt="Kappa and meen curry"
                  />
                  <span className="food-tag">TODAY'S SPECIAL</span>
                </div>
                <div className="product-info">
                  <div className="product-title-row">
                    <h3>Kappa &amp; Meen Curry</h3>
                    <b>₹80</b>
                  </div>
                  <p>
                    A Kerala favourite with tapioca and flavourful fish curry.
                  </p>
                  <button className="add-button" data-add="kappa" type="button">
                    Add to basket <span>＋</span>
                  </button>
                </div>
              </article>

              <article className="product-card">
                <div className="product-image image-fish">
                  <img
                    src="/assets/menu-poster.webp"
                    alt="Kerala fish fry"
                  />
                  <span className="food-tag">ADD-ON</span>
                </div>
                <div className="product-info">
                  <div className="product-title-row">
                    <h3>Fish Fry</h3>
                    <b>₹80</b>
                  </div>
                  <p>
                    A spicy, homestyle fish fry to complete your meal.
                  </p>
                  <button className="add-button" data-add="fish" type="button">
                    Add to basket <span>＋</span>
                  </button>
                </div>
              </article>
            </div>
            <aside className="menu-note">
              <img
                src="/assets/round-label.webp"
                alt="Lunch Leaf round packaging label"
              />
              <div className="note-script">
                A little love<br />in every leaf.
              </div>
              <p>
                Our menu changes with the kitchen and the season. Ask us about
                today's availability.
              </p>
              <a href="#contact" className="inline-link">
                Ask about today's menu ↗
              </a>
            </aside>
          </div>
          <p className="price-note">
            Prices shown are sample menu prices taken from the menu artwork you
            provided. Please confirm availability and final pricing before
            launch.
          </p>
        </section>

        <section className="experience-section" id="experience">
          <div className="experience-inner section-wrap">
            <div className="experience-image">
              <img
                src="/assets/host-portrait.webp"
                alt="Lunch Leaf host welcoming guests"
              />
              <div className="image-label">
                <span>♥</span> Come as a guest. Leave as family.
              </div>
            </div>
            <div className="experience-copy">
              <div className="eyebrow eyebrow-light">MORE THAN A MEAL</div>
              <h2>
                Come over.<br />
                <em>We'll set the table.</em>
              </h2>
              <p>
                Enjoy a cosy home-dining experience with Lunch Leaf. Choose an
                available date and time, reserve your seats, and pay a small
                advance to confirm your booking.
              </p>
              <div className="experience-points">
                <div>
                  <span>01</span>
                  <div>
                    <b>Choose a date &amp; slot</b>
                    <small>See live availability before booking.</small>
                  </div>
                </div>
                <div>
                  <span>02</span>
                  <div>
                    <b>Tell us your guest count</b>
                    <small>Share dietary preferences and notes.</small>
                  </div>
                </div>
                <div>
                  <span>03</span>
                  <div>
                    <b>Confirm with an advance</b>
                    <small>Get your booking confirmation and details.</small>
                  </div>
                </div>
              </div>
              <button
                className="button button-gold"
                id="bookNowButton"
                type="button"
              >
                Reserve your table <span>↗</span>
              </button>
            </div>
          </div>
        </section>

        <section className="booking-section section-wrap" id="booking">
          <div className="booking-intro">
            <div className="eyebrow">YOUR PLACE AT OUR TABLE</div>
            <h2>
              Make a little<br />
              <em>room for good food.</em>
            </h2>
            <p>
              Home dining is by reservation only. Select a date and a time to
              see available places.
            </p>
            <div className="booking-mini-card">
              <span>✿</span>
              <div>
                <b>One host. A personal welcome.</b>
                <small>
                  Lunch Leaf starts with one home host and can grow to a family
                  of hosts.
                </small>
              </div>
            </div>
          </div>

          <div className="booking-card" id="bookingCard">
            <div className="booking-card-top">
              <div>
                <span className="step-label">BOOK YOUR EXPERIENCE</span>
                <h3>Reserve a seat</h3>
              </div>
              <span className="availability-pill">
                <i /> Sample slots
              </span>
            </div>
            <form id="bookingForm">
              <div className="form-grid">
                <label className="field" htmlFor="bookingDate">
                  Choose a date
                  <input type="date" id="bookingDate" required />
                </label>
                <label className="field" htmlFor="guestCount">
                  Guests
                  <select id="guestCount" defaultValue="2">
                    <option value="1">1 guest</option>
                    <option value="2">2 guests</option>
                    <option value="3">3 guests</option>
                    <option value="4">4 guests</option>
                    <option value="5">5 guests</option>
                    <option value="6">6 guests</option>
                  </select>
                </label>
              </div>

              <div className="field">
                <div className="field-heading">
                  <span>Available time slots</span>
                  <small id="slotHint">Select one slot</small>
                </div>
                <div className="slot-grid" id="slotGrid" />
              </div>

              <div className="field">
                <span className="field-label">Dining preference</span>
                <div className="choice-row">
                  <label className="choice">
                    <input
                      type="radio"
                      name="diningType"
                      value="Veg"
                      defaultChecked
                    />
                    <span>🌿 Vegetarian</span>
                  </label>
                  <label className="choice">
                    <input
                      type="radio"
                      name="diningType"
                      value="Non-veg"
                    />
                    <span>🍽️ Non-vegetarian</span>
                  </label>
                </div>
              </div>

              <label className="field" htmlFor="specialRequest">
                Special requests
                <textarea
                  id="specialRequest"
                  rows={2}
                  placeholder="Allergies, food preferences, or a note for your host..."
                />
              </label>

              <div className="booking-summary">
                <div>
                  <span>Estimated total</span>
                  <strong id="estimatedTotal">₹160</strong>
                </div>
                <small>
                  Advance due to confirm: <b id="advanceAmount">₹48</b>{" "}
                  <span>(30% demo setting)</span>
                </small>
              </div>
              <button
                type="submit"
                className="button button-primary button-full"
              >
                Continue to booking <span>→</span>
              </button>
              <p className="form-footnote">
                Booking and advance amounts in this preview are simulated. No
                real payment is taken.
              </p>
            </form>
          </div>
        </section>

        <section className="portal-section section-wrap" id="portals">
          <div className="section-heading portal-heading">
            <div>
              <div className="eyebrow">A SIMPLE, SECURE EXPERIENCE</div>
              <h2>
                Two sides.<br />
                <em>One warm welcome.</em>
              </h2>
            </div>
            <p>
              Separate spaces for guests and hosts. This preview includes a
              guest view and a single-host management view.
            </p>
          </div>
          <div className="portal-cards">
            <article className="portal-card guest-portal">
              <div className="portal-icon">♧</div>
              <div className="portal-kicker">FOR GUESTS</div>
              <h3>
                Your next meal<br />starts here.
              </h3>
              <p>
                Sign in, book a slot, manage your reservations, and see your
                order history.
              </p>
              <button
                className="button button-primary"
                id="guestPortalButton"
                type="button"
              >
                Open guest portal ↗
              </button>
            </article>
            <article className="portal-card host-portal">
              <div className="portal-icon">⌂</div>
              <div className="portal-kicker">FOR THE HOST</div>
              <h3>
                Welcome to<br />your kitchen.
              </h3>
              <p>
                Manage bookings, set available slots, confirm advances, and
                update your menu.
              </p>
              <button
                className="button button-outline-light"
                id="hostPortalButton"
                type="button"
              >
                Open host portal ↗
              </button>
            </article>
          </div>
        </section>

        <section className="story-section section-wrap" id="story">
          <div className="story-copy">
            <div className="eyebrow">THE LUNCH LEAF PROMISE</div>
            <h2>
              Good food.<br />
              <em>Good mood.</em>
            </h2>
            <p>
              Lunch Leaf brings the familiar joy of a homemade Kerala meal to
              every order and every guest. From the first fold of a banana leaf
              to the last bite, every detail is wrapped with love.
            </p>
            <div className="signature">
              Wrapped with love <span>♥</span>
            </div>
          </div>
          <div className="story-visual">
            <img
              src="/assets/brand-bag.webp"
              alt="Lunch Leaf branded carry bag"
            />
            <div className="story-seal">
              MADE FRESH<br />
              <b>♥</b>
              <br />
              WITH LOVE
            </div>
          </div>
        </section>

        <section className="contact-section" id="contact">
          <div className="section-wrap contact-inner">
            <div>
              <div className="eyebrow eyebrow-light">LET'S TALK FOOD</div>
              <h2>
                We'd love to<br />
                <em>hear from you.</em>
              </h2>
              <p>
                Questions about the menu, a home-dining slot, or a special
                request? Reach out to Lunch Leaf.
              </p>
            </div>
            <div className="contact-details">
              <a href="tel:+917511153389">
                <span>☎</span>
                <div>
                  <small>CALL / WHATSAPP</small>
                  <b>+91 75111 53389</b>
                </div>
              </a>
              <a href="mailto:lunchleaf26@gmail.com">
                <span>✉</span>
                <div>
                  <small>EMAIL</small>
                  <b>lunchleaf26@gmail.com</b>
                </div>
              </a>
              <div>
                <span>⌖</span>
                <div>
                  <small>FIND US</small>
                  <b>
                    Netaji Road, Edappally,<br />
                    Ernakulam, Kerala 682024
                  </b>
                </div>
              </div>
              <div className="social-links">
                <a
                  href="https://instagram.com/_lunchleaf_"
                  target="_blank"
                  rel="noreferrer"
                >
                  Instagram ↗
                </a>
                <a
                  href="https://facebook.com/LUNCHLEAF"
                  target="_blank"
                  rel="noreferrer"
                >
                  Facebook ↗
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-brand">
          <img src="/assets/lunch-leaf-logo.webp" alt="Lunch Leaf" />
          <span>Wrapped with Love</span>
        </div>
        <p>Homemade Kerala goodness, one leaf at a time.</p>
        <small>
          © <span id="year" /> Lunch Leaf. All rights reserved.{" "}
          <span className="footer-fssai">FSSAI Reg. No. 21326188000487</span>
        </small>
      </footer>

      <div className="modal-backdrop" id="modalBackdrop" aria-hidden="true">
        <section
          className="modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modalTitle"
        >
          <button
            className="modal-close"
            id="modalClose"
            aria-label="Close dialog"
            type="button"
          >
            ×
          </button>
          <div id="modalContent" />
        </section>
      </div>
      <div className="toast" id="toast" role="status" />

      {/* Keep the existing DOM-based preview interactions, if app.js is in /public. */}
      <Script src="/app.js" strategy="afterInteractive" />
    </>
  );
}