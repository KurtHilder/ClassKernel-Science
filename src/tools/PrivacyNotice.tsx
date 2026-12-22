import Modal from "../components/Modal";
import { CONTACT_EMAIL, PRIVACY_UPDATED } from "./contact";
import "./access.css";

// The privacy notice (ClassKernel Science's own), from the front page's footer
// and from Request access. PRIVACY.md in the repository says the same: change
// both together, with PRIVACY_UPDATED (contact.ts), which a unit test checks
// against the date at the top of PRIVACY.md.

const ext = { target: "_blank", rel: "noopener noreferrer" } as const;

export default function PrivacyNotice({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Privacy" onClose={onClose} className="privacy-dialog">
      <div className="privacy-text">
        <p className="muted">Last updated {PRIVACY_UPDATED}</p>

        <h3>Who looks after it</h3>
        <p>
          ClassKernel Science is made and run by Kurt Hilder. Questions about your details go to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>

        <h3>What stays on your device</h3>
        <p>
          Everything you make in the tools stays on your device: nothing is uploaded. Your settings (the theme, a tool's
          set-up, the test timer's presets, the circuit you were working on) and whether this browser has the full
          toolbox are kept in your browser's own storage. What you type into a tool, such as a question or a table of
          readings, is kept there too, but only until you close the tab. (A browser that reopens a closed tab can bring
          it back.) Pictures and files you save are downloaded to your device. Clearing this site's data in your browser
          removes all of it.
        </p>

        <h3>The microphone and the phone's sensors</h3>
        <p>
          The Noise Meter and the Pitch Meter listen through the microphone. The Tilt Meter, the Motion Sensor and the
          Magnetic Compass read the phone's motion sensors and compass. Your browser asks your permission before any of
          them starts, and you can take it back at any time in the browser's settings. The sound and the readings are
          worked out on your device as they come in. No sound is recorded, and nothing is sent anywhere. The Tilt
          Meter's trials and the Motion Sensor's last run are kept until you close the tab, like what you type. A graph
          or table of readings is saved only when you choose Save, and then only to your device. While a phone-sensor
          tool is running, it keeps the screen awake.
        </p>
        <p>The QR code that opens a tool on a phone is drawn on your device. It holds only the tool's web address.</p>

        <h3>Visit counts</h3>
        <p>
          The site counts visits, which tools are opened, and taps on the locked tools and the Request access buttons,
          with{" "}
          <a href="https://www.cloudflare.com/privacypolicy/" {...ext}>
            Cloudflare Web Analytics
          </a>{" "}
          and{" "}
          <a href="https://www.goatcounter.com/help/privacy" {...ext}>
            GoatCounter
          </a>
          . Both describe themselves as using no cookies and not following you from site to site. No names, email
          addresses or passwords are sent. Like any website, they see your device's internet (IP) address when it
          connects; they use it to tell which country a visit came from, and say they don't use it to identify you.
        </p>
        <p>
          The site is hosted on{" "}
          <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" {...ext}>
            GitHub Pages
          </a>
          , which keeps a record of visitors' IP addresses for security.
        </p>

        <h3>When you email me</h3>
        <p>
          If you ask for access or write to me, I receive your name, your school or organisation, your email address
          and whatever you write. I use them only to reply, to decide on access and to talk with you about the tools. I
          don't share or sell them, and I don't add you to a mailing list. Emails are kept in my Proton Mail inbox while
          we're in touch; ask, and I'll delete them.
        </p>
        <p>If you're a learner under 18, please ask your teacher to request access for your class instead of emailing me yourself.</p>

        <h3>Your rights</h3>
        <p>
          Under South Africa's Protection of Personal Information Act (POPIA) you may ask to see, correct or delete the
          details I have about you: email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. If you're unhappy with
          how I've handled them, you can complain to the{" "}
          <a href="https://inforegulator.org.za/" {...ext}>
            Information Regulator
          </a>
          .
        </p>

        <h3>Changes</h3>
        <p>When this notice changes, the date at the top changes with it.</p>
      </div>
      <div className="actions">
        <button type="button" className="primary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
