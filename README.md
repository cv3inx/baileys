# @vltcs/baileys

<p align=center>
   Enhanced and optimized Baileys v7 WhatsApp Web API engine, customized by Zireku for high-performance bot architectures.
   <br><br>
   <a href="https://github.com/cv3inx/baileys">
      <img src="https://img.shields.io/badge/Engine-Baileys_v7_Zireku_Edition-1e1b4b?style=for-the-badge&logo=whatsapp&logoColor=25D366" alt="Baileys Zireku Edition" />
   </a>
   <a href="https://nodejs.org">
      <img src="https://img.shields.io/badge/Node.js-%3E%3D20.0.0-1e1b4b?style=for-the-badge&logo=nodedotjs&logoColor=5FA04E" alt="Node.js 20+" />
   </a>
   <a href="https://www.npmjs.com/package/@itsliaaa/baileys">
      <img src="https://img.shields.io/badge/Forked_From-@itsliaaa%2Fbaileys-302b63?style=for-the-badge&logo=npm&logoColor=CB3837" alt="Forked from @itsliaaa/baileys" />
   </a>
   <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-1e1b4b?style=for-the-badge&logo=open-source-initiative&logoColor=white" alt="License MIT" />
   </a>
   <a href="#">
      <img src="https://img.shields.io/badge/Module-ESM_Only-1e1b4b?style=for-the-badge&logo=javascript&logoColor=F7DF1E" alt="ESM Only" />
   </a>
</p>

### Highlights

This build is customized and maintained by Zireku for production bot architectures, based upon the enhanced foundations of [@itsliaaa/baileys](https://www.npmjs.com/package/@itsliaaa/baileys) and [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys):

- Memory Optimization: Selective History Sync toggle to reduce memory consumption on high-traffic bots.
- Crash-Guard Socket Isolation: Prevents failing sockets from crashing the entire host process.
- Accelerated Group Cryptography: Optimized XEdDSA cryptographic verification and session caching.
- Enhanced Newsletter Support: Full support for WhatsApp Channels (newsletter) media uploads and metadata.
- Interactive Messages & Albums: Support for buttons, list carousels, album groups, and multi-image dispatching.
- No obfuscation. Easy to read and audit.
- No auto-follow channel behavior.

> [!IMPORTANT]
> Hi everyone,
>
> I want to clarify two separate attribution issues regarding packages derived from this fork.
>
> 1. Direct redistribution of modifications without attribution
>
> The following packages are operated by the same individual under multiple npm accounts:
>
> - [@nuisockets](https://www.npmjs.com/package/@nuisockets/baileys)
> - [@nuiisatoru](https://www.npmjs.com/package/@nuiisatoru/baileys)
> - [@nuiisweetberry](https://www.npmjs.com/package/@nuiisweetberry/baileys)
> - [@nuiisweety](https://www.npmjs.com/package/@nuiisweety/baileys)
>
> These packages redistribute files and modifications originating from this fork while removing contributor credits and modification notes.
>
> 2. Rebranded republishes of this fork
>
> - [@lumina-md](https://www.npmjs.com/package/@lumina-md/baileys)
> - [@sairidev](https://www.npmjs.com/package/@sairidev/baileys-new)
> - [@lordmega/baileys](https://www.npmjs.com/package/@lordmega/baileys)
> - [phantom-baileys](https://www.npmjs.com/package/phantom-baileys)
> - [nexora-baileys](https://www.npmjs.com/package/nexora-baileys)
>
> These packages primarily repackage or republish this fork under different names while failing to preserve proper attribution, credits, or modification notes.
>
> To be clear, I am **NOT** the original maintainer of Baileys. Full credit and respect belong to:
>
> https://github.com/WhiskeySockets/Baileys
>
> **Forking is completely acceptable. Removing attribution, contributor credits, or modification history is not.**
>
> Please report if necessary.
>
> Thank you.

> [!NOTE]
> This project is a customized distribution based on [@itsliaaa/baileys](https://www.npmjs.com/package/@itsliaaa/baileys) by Lia Wynn, which itself is derived from the upstream project [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys). Full attribution and credit belong to the upstream authors.

### Table of Contents

- [Highlights](#highlights)
- [Release 0.3.58](#release-0358)
- [Internal Adjustments](#internal-adjustments)
- [Messages Handling & Compatibility](#messages-handling--compatibility)
- [Additional Message Options](#additional-message-options)
- [WhatsApp Protocol Extensions](#whatsapp-protocol-extensions)
- [Installation](#installation)
  - [Import (ESM & CJS)](#import-esm--cjs)
- [Connect to WhatsApp (Quick Step)](#connect-to-whatsapp-quick-step)
  - [Auth State](#auth-state)
- [Implementing Data Store](#implementing-data-store)
- [WhatsApp IDs Explain](#whatsapp-ids-explain)
- [Sending Messages](#sending-messages)
  - [Text](#text)
  - [Scheduled Messages](#scheduled-messages)
  - [Mention](#mention)
  - [Reaction](#reaction)
  - [Pin Message](#pin-message)
  - [Keep Chat](#keep-chat)
  - [Forward Message](#forward-message)
  - [Contact](#contact)
  - [Location](#location)
  - [Event](#event)
  - [Group Invite](#group-invite)
  - [Product](#product)
  - [Poll](#poll)
  - [Button Response](#button-response)
  - [Rich Response](#rich-response)
  - [Message with Code Block](#message-with-code-block)
  - [Message with Inline Entities](#message-with-inline-entities)
  - [Message with Table](#message-with-table)
  - [Status Mention](#status-mention)
- [Sending Media Messages](#sending-media-messages)
  - [Image](#image)
  - [Video](#video)
  - [Sticker](#sticker)
  - [Sound Sticker](#sound-sticker)
  - [Audio](#audio)
  - [Document](#document)
  - [Album (Image & Video)](#album-image--video)
  - [Sticker Pack](#sticker-pack)
- [Sending Interactive Messages](#sending-interactive-messages)
  - [Buttons](#buttons)
  - [List](#list)
  - [Interactive](#interactive)
  - [Hydrated Template](#hydrated-template)
- [Sending Payment Messages](#sending-payment-messages)
  - [Invite Payment](#invite-payment)
  - [Invoice](#invoice)
  - [Order](#order)
  - [Request Payment](#request-payment)
- [Other Message Options](#other-message-options)
  - [AI Icon](#ai-icon)
  - [Ephemeral](#ephemeral)
  - [External Ad Reply](#external-ad-reply)
  - [Group Status](#group-status)
  - [Lottie Sticker](#lottie-sticker)
  - [Raw](#raw)
  - [Secure Meta Service Label](#secure-meta-service-label)
  - [Spoiler](#spoiler)
  - [View Once](#view-once)
  - [View Once V2](#view-once-v2)
  - [View Once V2 Extension](#view-once-v2-extension)
- [Modify Messages](#modify-messages)
  - [Delete Messages](#delete-messages)
  - [Edit Messages](#edit-messages)
- [Additional Contents](#additional-contents)
  - [Find User ID (JID|PN/LID)](#find-user-id-jidpnlid)
  - [Request Custom Pairing Code](#request-custom-pairing-code)
  - [Image Processing](#image-processing)
  - [Newsletter Management](#newsletter-management)
  - [Group Management](#group-management)
  - [Community Management](#community-management)
  - [Profile Management](#profile-management)
  - [Business Management](#business-management)
    - [Chat Assignments](#chat-assignments)
  - [Privacy Management](#privacy-management)
  - [Username Management](#username-management)
  - [USync Queries](#usync-queries)
  - [Interoperability (BirdyChat & Haiket)](#interoperability-birdychat--haiket)
  - [Account Security (Password & Passkey)](#account-security-password--passkey)
  - [Managed Accounts & Payments](#managed-accounts--payments)
  - [HTTPS GraphQL (Meta AI & Imagine)](#https-graphql-meta-ai--imagine)
  - [Events](#events)
- [Try the Bot](#try-the-bot)
- [Fork Base](#fork-base)
- [Credits](#credits)

### Release 0.3.58

This fork incorporates updates from WhiskeySockets/Baileys v7.2.2 through v7.2.4.

- WhatsApp Business chat assignments and fixes for pairing codes, message retries, albums, and ranged media downloads. [Upstream v7.2.2 release notes](https://github.com/WhiskeySockets/Baileys/releases/tag/v7.2.2)
- Improved channel reactions, replies, and link previews, plus fixes for pinned chats during initial sync and media downloads through a proxy. [Upstream v7.2.3 release notes](https://github.com/WhiskeySockets/Baileys/releases/tag/v7.2.3)
- Scheduled messages, native sticker packs, username updates, and `node:sqlite` support in `useSqliteAuthState`. The `buttons` input to `sendMessage` now sends a native-flow message. [Upstream v7.2.4 release notes](https://github.com/WhiskeySockets/Baileys/releases/tag/v7.2.4)

### Internal Adjustments

- Fixed an issue where media could not be sent to newsletters due to an upstream issue.
- Reintroduced [`makeInMemoryStore`](#%EF%B8%8F-implementing-data-store) with a minimal ESM adaptation and small adjustments for Baileys v7.
- Switched FFmpeg execution from `exec` to `spawn` for safer process handling.
- Added [`@napi-rs/image`](https://www.npmjs.com/package/@napi-rs/image) as a supported image processing backend in [`getImageProcessingLibrary()`](#%EF%B8%8F-image-processing), offering a balance between performance and compatibility.
- Recovered the phone number for LID-addressed senders that arrive without one, so [username](#-username-management) users no longer show up as a bare `@lid`. **[NEW]**
- Routed top-level call stanzas (`<offer>`, `<terminate>`, …) that arrive outside a `<call>` wrapper, and acknowledged them — previously they were never acked, so the server kept redelivering them. **[NEW]**
- Decrypted `msmsg` Meta AI bot replies instead of dropping them. The `messageSecret` is captured at send time and recovered from `getMessage` after a restart. **[NEW]**
- Parsed the USync fields that were previously left as TODOs: per-protocol errors with backoff, cache `refresh` hints, `side_list`, per-contact privacy tokens, and blocked-by-contact detection. **[NEW]**
- Fixed the USync username parser, which returned `null` for the `Uint8Array` payloads the binary decoder actually produces. **[NEW]**

### Messages Handling & Compatibility

- Expanded messages support for:
- [Album Message](#%EF%B8%8F-album-image--video)
- [Group Status Message](#%E2%80%8D%E2%80%8D-group-status)
- [Interactive Message](#-sending-interactive-messages) (buttons, lists, native flows, templates, carousels).
- [Status Mention Message](#%EF%B8%8F-status-mention)
- [Sticker Pack Message](#-sticker-pack)
- [Rich Response Message](#-rich-response) **[NEW]**
- [Message with Code Blocks](#-message-with-code-block) **[NEW]**
- [Message with Inline Entities](#-message-with-inline-entities) **[NEW]**
- [Message with Table](#-message-with-table) **[NEW]**
- [Payment-related Message](#-sending-payment-messages) (payment requests, invites, orders, invoices).
- Simplified sending messages with ad thumbnail using [`externalAdReply`](#-external-ad-reply), without requiring manual `contextInfo`.
- Added support for quoting messages inside channel (newsletter). **[NEW]**
- Added support for [custom button icon](#%EF%B8%8F-interactive). **[NEW]**

### Additional Message Options

- Added optional boolean flags for message handling:
- [`ai`](#-ai-icon) - AI icon on message
- [`mentionAll`](#-mention) - Mention all group participants without requiring their JIDs in `mentions` or `mentionedJid` **[NEW]**
- [`ephemeral`](#-ephemeral), [`groupStatus`](#%E2%80%8D%E2%80%8D-group-status), [`isLottie`](#-lottie-sticker), [`spoiler`](#-spoiler), [`viewOnce`](#%EF%B8%8F-view-once), [`viewOnceV2`](#%EF%B8%8F-view-once-v2), [`viewOnceV2Extension`](#%EF%B8%8F-view-once-v2-extension), [`interactiveAsTemplate`](#%EF%B8%8F-interactive) - Message wrappers
- [`secureMetaServiceLabel`](#%EF%B8%8F-secure-meta-service-label) - Secure meta service label on message **[NEW]**
- [`raw`](#-raw) - Build your message manually **(DO NOT USE FOR EXPLOITATION)**
- [`statusPrivacy`](#%EF%B8%8F-status-mention) - Control who receives a status broadcast (`contacts` | `allowlist` | `denylist`) **[NEW]**

### WhatsApp Protocol Extensions

Additional WhatsApp protocol features available in this fork.

| Feature                | What it does                                                                         | Reference                                                |
| ---------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| **Username**           | Look up accounts by `@username`, and claim / change / remove your own                | [Username Management](#username-management)              |
| **USync protocols**    | Business profile, profile picture, About text, side list, and device feature queries | [USync Queries](#-usync-queries)                         |
| **MEX privacy**        | Privacy settings, contact allow/deny lists, About text, contact integrity checks     | [Privacy Management](#-privacy-management)               |
| **Interoperability**   | Cross-platform chats and groups with BirdyChat and Haiket                            | [Interoperability](#-interoperability-birdychat--haiket) |
| **Account security**   | Account password and passkey (FIDO2 / WebAuthn) management                           | [Account Security](#-account-security-password--passkey) |
| **Managed accounts**   | Parental / family account linking, payments passkey, UPI onboarding                  | [Managed Accounts](#-managed-accounts--payments)         |
| **HTTPS GraphQL**      | Meta AI memory, Imagine image/video generation, AI personas, events, payments        | [HTTPS GraphQL](#-https-graphql-meta-ai--imagine)        |
| **Meta AI decryption** | Decrypts `msmsg` (`messageSecret`-encrypted) Meta AI bot replies                     | —                                                        |
| **Call details**       | `callKey` (raw SRTP key), audio/video codecs, group roster, call-link waiting room   | [Events](#-events)                                       |
| **Newsletter status**  | `newsletter.status` event for server-pushed channel posts, with engagement counters  | [Events](#-events)                                       |
| **LID fallback**       | Recovers the phone number for senders who only expose a `@lid` (e.g. username users) | [WhatsApp IDs Explain](#-whatsapp-ids-explain)           |

> [!WARNING]
> These features rely on WhatsApp's internal MEX (GraphQL-over-WebSocket) and HTTPS GraphQL protocols. The numeric query IDs were captured from a specific WhatsApp client version and **may stop working after a WhatsApp update** — a rejected query usually means the ID is stale, not that the code is broken.

### Installation

Install `@vltcs/baileys` from the GitHub archive for the `main` branch.

```bash
npm install https://github.com/cv3inx/baileys/archive/refs/heads/main.tar.gz
```

To declare the dependency in `package.json`, use the same GitHub source.

```json
{
  "dependencies": {
    "@vltcs/baileys": "https://github.com/cv3inx/baileys/archive/refs/heads/main.tar.gz"
  }
}
```

#### Import (ESM & CJS)

ES modules

```javascript
import { makeWASocket } from "@vltcs/baileys";
```

CommonJS on Node.js 24

```javascript
const { makeWASocket } = require("@vltcs/baileys");
```

### Connect to WhatsApp (Quick Step)

```javascript
import { makeWASocket, delay, DisconnectReason, useMultiFileAuthState } from '@vltcs/baileys'
import { Boom } from '@hapi/boom'
import pino from 'pino'

// --- Connect with pairing code
const myPhoneNumber = '6288888888888'

const logger = pino({ level: 'silent' })

const connectToWhatsApp = async () => {
 const { state, saveCreds } = await useMultiFileAuthState('session')

 const sock = makeWASocket({
 logger,
 auth: state
 })

 sock.ev.on('creds.update', saveCreds)

 sock.ev.on('connection.update', (update) => {
 const { connection, lastDisconnect } = update
 if (connection === 'connecting' && !sock.authState.creds.registered) {
 await delay(1500)
 const code = await sock.requestPairingCode(myPhoneNumber)
 console.log(' Pairing code', ':', code)
 }
 else if (connection === 'close') {
 const shouldReconnect = new Boom(connection?.lastDisconnect?.error)?.output?.statusCode !== DisconnectReason.loggedOut
 console.log(' Connection closed because', lastDisconnect.error, ', reconnecting ', shouldReconnect)
 if (shouldReconnect) {
 connectToWhatsApp()
 }
 }
 else if (connection === 'open') {
 console.log(' Successfully connected to WhatsApp')
 }
 })

 sock.ev.on('messages.upsert', async ({ messages }) => {
 for (const message of messages) {
 if (!message.message) continue

 console.log(' Got new message', ':', message)
 await sock.sendMessage(message.key.remoteJid, {
 text: ' Hello world'
 })
 }
 })
}

connectToWhatsApp()
```

#### Auth State

> [!NOTE]
> You can use the experimental `useSingleFileAuthState` and `useSqliteAuthState` as an alternative to `useMultiFileAuthState`. However, `useSingleFileAuthState` already includes an internal caching mechanism, so there is no need to wrap `state.keys` with `makeCacheableSignalKeyStore`.

On Node.js runtimes with built-in SQLite, use `useSqliteAuthState({ dbPath: "session.sqlite", driver: "node:sqlite" })`.

### Implementing Data Store

> [!CAUTION]
> I highly recommend building your own data store, as keeping an entire chat history in memory can lead to excessive RAM usage.

```javascript
import { makeWASocket, makeInMemoryStore, delay, DisconnectReason, useMultiFileAuthState } from '@vltcs/baileys'
import { Boom } from '@hapi/boom'
import pino from 'pino'

const myPhoneNumber = '6288888888888'

// --- Create your store path
const storePath = './store.json'

const logger = pino({ level: 'silent' })

const connectToWhatsApp = async () => {
 const { state, saveCreds } = await useMultiFileAuthState('session')

 const sock = makeWASocket({
 logger,
 auth: state
 })

 const store = makeInMemoryStore({
 logger,
 socket: sock
 })

 store.bind(sock.ev)

 sock.ev.on('creds.update', saveCreds)

 sock.ev.on('connection.update', (update) => {
 const { connection, lastDisconnect } = update
 if (connection === 'connecting' && !sock.authState.creds.registered) {
 await delay(1500)
 const code = await sock.requestPairingCode(myPhoneNumber)
 console.log(' Pairing code', ':', code)
 }
 else if (connection === 'close') {
 const shouldReconnect = new Boom(connection?.lastDisconnect?.error)?.output?.statusCode !== DisconnectReason.loggedOut
 console.log(' Connection closed because', lastDisconnect.error, ', reconnecting ', shouldReconnect)
 if (shouldReconnect) {
 connectToWhatsApp()
 }
 }
 else if (connection === 'open') {
 console.log(' Successfully connected to WhatsApp')
 }
 })

 sock.ev.on('chats.upsert', () => {
 console.log(' Got chats', store.chats.all())
 })

 sock.ev.on('contacts.upsert', () => {
 console.log(' Got contacts', Object.values(store.contacts))
 })

 // --- Read store from file
 store.readFromFile(storePath)

 // --- Save store every 3 minutes
 setInterval(() => {
 store.writeToFile(storePath)
 }, 180000)
}

connectToWhatsApp()
```

### WhatsApp IDs Explain

`id` is the WhatsApp ID, called `jid` and `lid` too, of the person or group you're sending the message to.

- It must be in the format `[country code][phone number]@s.whatsapp.net`
- Example for people: `19999999999@s.whatsapp.net` and `12699999999@lid`.
- For groups, it must be in the format `123456789-123345@g.us`.
- For Meta AI, it's `11111111111@bot`.
- For broadcast lists, it's `[timestamp of creation]@broadcast`.
- For stories, the ID is `status@broadcast`.

> [!IMPORTANT]
> Senders who set a WhatsApp [username](#-username-management) arrive LID-addressed, and WhatsApp sends **no** phone number alongside them. This fork recovers the phone number from the local LID↔PN mapping and fills in `key.remoteJidAlt` (or `key.participantAlt` in groups). **[NEW]**
>
> That recovery only works once a mapping exists — from history sync, group metadata, or an earlier chat. On a first-ever contact from a username user there is genuinely no phone number to recover, so **handle `@lid` natively** rather than assuming a phone number is always available.

### Sending Messages

> [!NOTE]
> You can get the `jid` from `message.key.remoteJid` in the first example.

#### Text

```javascript
// --- Send a regular text message
sock.sendMessage(
  jid,
  {
    text: " Hello",
  },
  {
    quoted: message,
  },
);

// --- Send a text message with a link preview
const urlA = "https://github.com/cv3inx/baileys";

sock.sendMessage(jid, {
  text: urlA + " Check it out!",
  linkPreview: {
    "matched-text": urlA,
    title: " @vltcs/baileys",
    description: "Underrated Baileys Fork",
    previewType: 0, // --- Use 1 for video playback in the link preview
    jpegThumbnail: fs.readFileSync("./path/to/image.jpg"),
  },
});

// --- Send a text message with a large link preview and favicon
import { prepareWAMessageMedia } from "@vltcs/baileys";

const urlB = "https://github.com/cv3inx/baileys#readme";

const { imageMessage: image } = await prepareWAMessageMedia(
  {
    image: {
      url: "./path/to/image.jpg",
    },
  },
  {
    upload: sock.waUploadToServer,
    mediaTypeOverride: "thumbnail-link",
  },
);

// --- Set the thumbnail display size
image.height = 720;
image.width = 480;

sock.sendMessage(jid, {
  text: urlB + " Check it out!",
  linkPreview: {
    "matched-text": urlB,
    title: " @vltcs/baileys",
    description: "Underrated Baileys Fork",
    previewType: 0,
    jpegThumbnail: fs.readFileSync("./path/to/image.jpg"),
    highQualityThumbnail: image,
    linkPreviewMetadata: {
      linkMediaDuration: 0, // --- Duration in seconds (for video/audio content)
      socialMediaPostType: 1, // --- Enum: 0 = NONE, 1 = REEL, 2 = LIVE_VIDEO, 3 = LONG_VIDEO, 4 = SINGLE_IMAGE, 5 = CAROUSEL
    }, // --- Additional metadata for large link preview
  },
  favicon: {
    url: "./path/to/tiny-image.ico",
  },
});
```

#### Scheduled Messages

Pass a future `Date` or Unix timestamp in seconds as `scheduledTimestamp` to schedule a message in a direct or group chat.

```javascript
const scheduled = await sock.sendMessage(
  jid,
  { text: "Time for our check-in" },
  { scheduledTimestamp: new Date(Date.now() + 60 * 60 * 1000) },
);
```

Before delivery, cancel a message scheduled by this socket with `await sock.unscheduleMessage(jid, scheduled.key)`.

#### Mention

```javascript
// --- Regular mention
sock.sendMessage(
  jid,
  {
    text: " Hello @628123456789",
    mentions: ["628123456789@s.whatsapp.net"],
  },
  {
    quoted: message,
  },
);

// --- Mention all
sock.sendMessage(
  jid,
  {
    text: " Hello @all",
    mentionAll: true,
  },
  {
    quoted: message,
  },
);
```

#### Reaction

```javascript
sock.sendMessage(jid, {
  react: {
    key: message.key,
    text: "",
  },
});
```

#### Pin Message

```javascript
sock.sendMessage(jid, {
  pin: message.key,
  time: 86400, // --- Set the value in seconds: 86400 (1d), 604800 (7d), or 2592000 (30d)
  type: 1, // --- Or 2 to remove
});
```

#### Keep Chat

> [!NOTE]
> Keep Chat can only be used in chats or groups with disappearing messages enabled.

```javascript
sock.sendMessage(jid, {
  keep: message.key,
  type: 1, // --- Or 2 to remove
});
```

#### Forward Message

```javascript
sock.sendMessage(jid, {
  forward: message,
  force: true, // --- Optional
});
```

#### Contact

```javascript
const vcard =
  "BEGIN:VCARD\n" +
  "VERSION:3.0\n" +
  "FN:Lia Wynn\n" +
  "ORG:Waitress;\n" +
  "TEL;type=CELL;type=VOICE;waid=628123456789:+62 8123 4567 89\n" +
  "END:VCARD";

sock.sendMessage(
  jid,
  {
    contacts: {
      displayName: "Lia Wynn",
      contacts: [{ vcard }],
    },
  },
  {
    quoted: message,
  },
);
```

#### Location

```javascript
sock.sendMessage(
  jid,
  {
    location: {
      degreesLatitude: 24.121231,
      degreesLongitude: 55.1121221,
      name: " I am here",
    },
  },
  {
    quoted: message,
  },
);
```

#### Event

```javascript
sock.sendMessage(
  jid,
  {
    event: {
      name: " Meet & Mingle Party",
      description:
        "Meet & Mingle Party is a fun, casual gathering to connect, chat, and build new relationships within the community.",
      call: "audio", // --- Or "video", this field is optional
      startDate: new Date(Date.now() + 3600000),
      endDate: new Date(Date.now() + 28800000),
      isCancelled: false, // --- Optional
      isScheduleCall: false, // --- Optional
      extraGuestsAllowed: false, // --- Optional
      location: {
        name: "Jakarta",
        degreesLatitude: -6.2,
        degreesLongitude: 106.8,
      },
    },
  },
  {
    quoted: message,
  },
);
```

#### Group Invite

```javascript
const inviteCode = groupUrl.split("chat.whatsapp.com/")[1]?.split("?")[0];

const groupJid = "1201111111111@g.us";
const groupName = "@vltcs/baileys";

sock.sendMessage(
  jid,
  {
    groupInvite: {
      inviteCode,
      inviteExpiration: Date.now() + 86400000,
      text: " Hello, we invite you to join our group.",
      jid: groupJid,
      subject: groupName,
    },
  },
  {
    quoted: message,
  },
);
```

#### Product

```javascript
import { randomUUID } from "crypto";

sock.sendMessage(jid, {
  image: {
    url: "./path/to/image.jpg",
  },
  body: " Check my product here!",
  footer: "@vltcs/baileys",
  product: {
    currencyCode: "IDR",
    description: " Interesting product!",
    priceAmount1000: 70_000_000,
    productId: randomUUID(),
    productImageCount: 1,
    salePriceAmount1000: 65_000_000,
    signedUrl: "https://github.com/cv3inx/baileys",
    title: " Starseed (Premium)",
    url: "https://github.com/cv3inx/baileys",
  },
  businessOwnerJid: "0@s.whatsapp.net",
});
```

#### Poll

```javascript
// --- Regular poll message
sock.sendMessage(jid, {
 poll: {
 name: ' Voting time',
 values: ['Yes', 'No'],
 selectableCount: 1,
 toAnnouncementGroup: false,
 endDate: new Date(Date.now() + 28800000), // --- Optional
 hideVoter: false, // --- Optional
 canAddOption: false // --- Optional
 }
}, {
 quoted: message
})

// --- Quiz (only for newsletter)
sock.sendMessage('1211111111111@newsletter', {
 poll: {
 name: ' Quiz',
 values: ['Yes', 'No'],
 correctAnswer: 'Yes',
 pollType: 1
 }
}, {
 quoted: message
})

// --- Poll result
sock.sendMessage(jid, {
 pollResult: {
 name: ' Poll Result',
 votes: [{
 name: 'Nice',
 voteCount: 10
 }, {
 name: 'Nah',
 voteCount: 2
 }],
 pollType: 0 // Or 1 for quiz
 }
}, {
 quoted: message
})

// --- Poll update
sock.sendMessage(jid, {
 pollUpdate: {
 metadata: {},
 key: message.key,
 vote: {
 enclv: /* <Buffer> */,
 encPayload: /* <Buffer> */
 }
 }
}, {
 quoted: message
})
```

#### Button Response

```javascript
// --- Using buttonsResponseMessage
sock.sendMessage(
  jid,
  {
    type: "plain",
    buttonReply: {
      id: "#Menu",
      displayText: " Interesting Menu",
    },
  },
  {
    quoted: message,
  },
);

// --- Using interactiveResponseMessage
sock.sendMessage(
  jid,
  {
    flowReply: {
      format: 0,
      text: " Response",
      name: "menu_options",
      paramsJson: JSON.stringify({
        id: "#Menu",
        description: " Interesting Menu",
      }),
    },
  },
  {
    quoted: message,
  },
);

// --- Using listResponseMessage
sock.sendMessage(
  jid,
  {
    listReply: {
      title: " See More",
      description: " Interesting Menu",
      id: "#Menu",
    },
  },
  {
    quoted: message,
  },
);

// --- Using templateButtonReplyMessage
sock.sendMessage(
  jid,
  {
    type: "template",
    buttonReply: {
      id: "#Menu",
      displayText: " Interesting Menu",
      index: 1,
    },
  },
  {
    quoted: message,
  },
);
```

#### Rich Response

> [!NOTE]
> `richResponse[]` is a representation of [`submessages[]`](https://baileys.wiki/docs/api/namespaces/proto/interfaces/IAIRichResponseSubMessage) inside `richResponseMessage`.

> [!TIP]
> You can still use the original [`submessages[]`](https://baileys.wiki/docs/api/namespaces/proto/interfaces/IAIRichResponseSubMessage) field directly.
> The code example below is just an implementation using a helper, not a required structure.

```javascript
sock.sendMessage(jid, {
  disclaimerText: "RAW submessages structure example",
  richResponse: [
    {
      text: "Example Usage",
    },
    {
      language: "javascript",
      code: [
        {
          highlightType: 0,
          codeContent: 'console.log("Hello, World!")',
        },
      ],
    },
    {
      text: "Pretty simple, right?\n",
    },
    {
      text: "Comparison between Node.js, Bun, and Deno",
    },
    {
      title: "Runtime Comparison",
      table: [
        {
          isHeading: true,
          items: ["", "Node.js", "Bun", "Deno"],
        },
        {
          isHeading: false,
          items: ["Engine", "V8 (C++)", "JavaScriptCore (C++)", "V8 (C++)"],
        },
        {
          isHeading: false,
          items: ["Performance", "4/5", "5/5", "4/5"],
        },
      ],
    },
    {
      text: "Does this help clarify the differences?",
    },
  ],
});
```

> [!TIP]
> You can easily add syntax highlighting by importing `tokenizeCode` directly from Baileys.

```javascript
import { tokenizeCode } from "@vltcs/baileys";

const language = "javascript";
const code = 'console.log("Hello, World!")';

sock.sendMessage(jid, {
  disclaimerText: "Example of tokenizing Code Block",
  richResponse: [
    {
      text: "Example Usage",
    },
    {
      language,
      code: tokenizeCode(code, language),
    },
    {
      text: "Pretty simple, right?",
    },
  ],
});
```

> Supported Languages: `css`, `html`, `javascript`, `typescript`, `python`, `golang`, `rust`, `c`, `c#`, `c++`, `bash`, `bat`, `powershell`.

#### Message with Code Block

> [!NOTE]
> This feature already includes a built-in tokenizer with `tokenizeCode`.

```javascript
sock.sendMessage(jid, {
  disclaimerText: "Code Block",
  headerText: "## Example Usage",
  contentText: "---",
  code: 'console.log("Hello, World!")',
  language: "javascript",
  footerText: "Pretty simple, right?",
});
```

#### Message with Inline Entities

```javascript
sock.sendMessage(jid, {
  disclaimerText: "Inline Entities",
  headerText: "## Check Out!",
  contentText: "---",
  links: [
    {
      text: "1. Google",
      title: "Popular Search Engine",
      url: "https://www.google.com/",
    },
    {
      text: "2. YouTube",
      title: "Popular Streaming Platform",
      url: "https://www.youtube.com/",
    },
    {
      text: "3. Modded Baileys",
      title: "Underrated Baileys Fork",
      url: "https://github.com/cv3inx/baileys",
    },
  ],
  footerText: "---",
});
```

#### Message with Table

```javascript
sock.sendMessage(jid, {
  disclaimerText: "Table",
  headerText: "## Comparison between Node.js, Bun, and Deno",
  contentText: "---",
  title: "Runtime Comparison",
  table: [
    ["", "Node.js", "Bun", "Deno"],
    ["Engine", "V8 (C++)", "JavaScriptCore (C++)", "V8 (C++)"],
    ["Performance", "4/5", "5/5", "4/5"],
  ],
  noHeading: false, // --- Optional
  footerText: "Does this help clarify the differences?",
});
```

#### Status Mention

```javascript
sock.sendMessage([jidA, jidB, jidC], {
  text: "Hello! ",
});
```

Pass `statusPrivacy` to control who receives a status broadcast. **[NEW]**

```javascript
sock.sendMessage(
  "status@broadcast",
  {
    text: "Hello! ",
  },
  {
    statusPrivacy: "contacts", // 'contacts' | 'allowlist' | 'denylist'
  },
);
```

> [!NOTE]
> The allow and deny lists themselves are managed separately, via [`updatePrivacyContactList`](#-privacy-management).

### Sending Media Messages

> [!NOTE]
> For media messages, you can pass a `Buffer` directly, or an object with either `{ stream: Readable }` or `{ url: string }` (local file path or HTTP/HTTPS URL).

#### Image

```javascript
sock.sendMessage(
  jid,
  {
    image: {
      url: "./path/to/image.jpg",
    },
    caption: " Superb",
  },
  {
    quoted: message,
  },
);
```

#### Video

```javascript
sock.sendMessage(
  jid,
  {
    video: {
      url: "./path/to/video.mp4",
    },
    gifPlayback: false, // --- Set true if you want to send video as GIF
    ptv: false, // --- Set true if you want to send video as PTV
    caption: " Superb",
  },
  {
    quoted: message,
  },
);
```

#### Sticker

```javascript
sock.sendMessage(
  jid,
  {
    sticker: {
      url: "./path/to/sticker.webp",
    },
  },
  {
    quoted: message,
  },
);
```

#### Sound Sticker

The sticker and its Ogg/Opus audio are uploaded separately. Baileys generates
and validates the audio streaming sidecar, embeds `AudioMessage` field 26, and
uses the native `audioStickerMessage` wrapper automatically.

```javascript
sock.sendMessage(
  jid,
  {
    sticker: await fs.promises.readFile("./path/to/sticker.webp"),
    stickerAudio: await fs.promises.readFile("./path/to/audio.opus"),
    stickerAudioSeconds: 10,
    isAnimated: true,
    width: 512,
    height: 512,
  },
  {
    quoted: message,
  },
);
```

`stickerAudio` must be a `Buffer` or `Uint8Array`. Do not set `ptt`; sound
stickers use their own WhatsApp media envelope rather than a voice-note message.

##### Sound Sticker in WhatsApp Channels (Newsletter)

When sending to WhatsApp Channels (`@newsletter`), sound stickers are uploaded unencrypted to the newsletter CDN without streaming sidecars and attached natively as `stickerMessage.audioMessage` without wrapper 134:

```javascript
// Send directly via standard sendMessage:
await sock.sendMessage("120363xxx@newsletter", {
  sticker: await fs.promises.readFile("./path/to/sticker.webp"),
  stickerAudio: await fs.promises.readFile("./path/to/audio.opus"),
  isAnimated: true,
});

// Or use the sendAudioSticker helper with a quoted message:
await sock.sendAudioSticker("120363xxx@newsletter", m.quoted);
```

#### Audio

```javascript
sock.sendMessage(
  jid,
  {
    audio: {
      url: "./path/to/audio.mp3",
    },
    ptt: false, // --- Set true if you want to send audio as Voice Note
  },
  {
    quoted: message,
  },
);
```

#### Document

```javascript
sock.sendMessage(
  jid,
  {
    document: {
      url: "./path/to/document.pdf",
    },
    mimetype: "application/pdf",
    caption: " My work!",
  },
  {
    quoted: message,
  },
);
```

#### Album (Image & Video)

```javascript
sock.sendMessage(
  jid,
  {
    album: [
      {
        image: {
          url: "./path/to/image.jpg",
        },
        caption: "1st image",
      },
      {
        video: {
          url: "./path/to/video.mp4",
        },
        caption: "1st video",
      },
      {
        image: {
          url: "./path/to/image.jpg",
        },
        caption: "2nd image",
      },
      {
        video: {
          url: "./path/to/video.mp4",
        },
        caption: "2nd video",
      },
    ],
  },
  {
    quoted: message,
  },
);
```

#### Sticker Pack

Send a native pack to a direct or group chat using `stickerPack`. A PNG cover and WebP stickers work without image conversion dependencies.

```javascript
await sock.sendMessage(jid, {
  stickerPack: {
    name: "My Sticker Pack",
    publisher: "Lia Wynn",
    cover: { url: "./path/to/cover.png" },
    stickers: [
      { data: { url: "./path/to/sticker-one.webp" } },
      { data: { url: "./path/to/sticker-two.webp" } },
    ],
  },
});
```

### Sending Interactive Messages

#### Buttons

```javascript
// --- Regular buttons message
sock.sendMessage(
  jid,
  {
    text: " Buttons!",
    footer: "@vltcs/baileys",
    buttons: [
      {
        text: " SignUp",
        id: "#SignUp",
      },
    ],
  },
  {
    quoted: message,
  },
);

// --- Buttons with Media & Native Flow
sock.sendMessage(
  jid,
  {
    image: {
      url: "./path/to/image.jpg",
    },
    caption: " Buttons and Native Flow!",
    footer: "@vltcs/baileys",
    buttons: [
      {
        text: " Rating",
        id: "#Rating",
      },
      {
        text: " Select",
        sections: [
          {
            title: " Section 1",
            rows: [
              {
                header: "",
                title: " Secret Ingredient",
                description: "",
                id: "#SecretIngredient",
              },
            ],
          },
          {
            title: " Section 2",
            highlight_label: " Popular",
            rows: [
              {
                header: "",
                title: " Coupon",
                description: "",
                id: "#CouponCode",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    quoted: message,
  },
);
```

#### List

> [!NOTE]
> It only works in private chat (`@s.whatsapp.net`).

```javascript
sock.sendMessage(
  jid,
  {
    text: " List!",
    footer: "@vltcs/baileys",
    buttonText: " Select",
    title: " Hello",
    sections: [
      {
        title: " Menu 1",
        rows: [
          {
            title: " AI",
            description: "",
            rowId: "#AI",
          },
        ],
      },
      {
        title: " Menu 2",
        rows: [
          {
            title: " Search",
            description: "",
            rowId: "#Search",
          },
        ],
      },
    ],
  },
  {
    quoted: message,
  },
);
```

#### Interactive

```javascript
// --- Native Flow
sock.sendMessage(
  jid,
  {
    image: {
      url: "./path/to/image.jpg",
    },
    caption: " Interactive!",
    footer: "@vltcs/baileys",
    optionText: " Select Options", // --- Optional, wrap all native flow into a single list
    optionTitle: " Select Options", // --- Optional
    offerText: " Newest Coupon!", // --- Optional, add an offer into message
    offerCode: "@vltcs/baileys", // --- Optional
    offerUrl: "https://github.com/cv3inx/baileys", // --- Optional
    offerExpiration: Date.now() + 3_600_000, // --- Optional
    nativeFlow: [
      {
        text: " Greeting",
        id: "#Greeting",
        icon: "review", // --- Optional
      },
      {
        text: " Call",
        call: "628123456789",
      },
      {
        text: " Copy",
        copy: "@vltcs/baileys",
      },
      {
        text: " Source",
        url: "https://github.com/cv3inx/baileys",
        useWebview: true, // --- Optional
      },
      {
        text: " Select",
        sections: [
          {
            title: " Section 1",
            rows: [
              {
                header: "",
                title: " Coupon",
                description: "",
                id: "#CouponCode",
              },
            ],
          },
          {
            title: " Section 2",
            highlight_label: " Popular",
            rows: [
              {
                header: "",
                title: " Secret Ingredient",
                description: "",
                id: "#SecretIngredient",
              },
            ],
          },
        ],
        icon: "default", // --- Optional
      },
    ],
    interactiveAsTemplate: false, // --- Optional, wrap the interactive message into a template
  },
  {
    quoted: message,
  },
);

// --- Carousel & Native Flow
sock.sendMessage(
  jid,
  {
    text: " Interactive with Carousel!",
    footer: "@vltcs/baileys",
    cards: [
      {
        image: {
          url: "./path/to/image.jpg",
        },
        caption: " Image 1",
        footer: " Pinterest",
        nativeFlow: [
          {
            text: " Source",
            url: "https://github.com/cv3inx/baileys",
            useWebview: true,
          },
        ],
      },
      {
        image: {
          url: "./path/to/image.jpg",
        },
        caption: " Image 2",
        footer: " Pinterest",
        offerText: " New Coupon!",
        offerCode: "@vltcs/baileys",
        offerUrl: "https://github.com/cv3inx/baileys",
        offerExpiration: Date.now() + 3_600_000,
        nativeFlow: [
          {
            text: " Source",
            url: "https://github.com/cv3inx/baileys",
          },
        ],
      },
      {
        image: {
          url: "./path/to/image.jpg",
        },
        caption: " Image 3",
        footer: " Pinterest",
        optionText: " Select Options",
        optionTitle: " Select Options",
        offerText: " New Coupon!",
        offerCode: "@vltcs/baileys",
        offerUrl: "https://github.com/cv3inx/baileys",
        offerExpiration: Date.now() + 3_600_000,
        nativeFlow: [
          {
            text: " Product",
            id: "#Product",
            icon: "default",
          },
          {
            text: " Source",
            url: "https://github.com/cv3inx/baileys",
          },
        ],
      },
    ],
  },
  {
    quoted: message,
  },
);

// --- Native Flow with Audio in the Footer
sock.sendMessage(
  jid,
  {
    text: " Music in the footer!",
    audioFooter: {
      url: "./path/to/audio.mp3",
    }, // --- Like other media upload methods, buffers and streams are supported
    nativeFlow: [
      {
        text: " Good, next",
        id: "#Next",
        icon: "review",
      },
      {
        text: " Skip",
        id: "#Skip",
        icon: "default",
      },
    ],
  },
  {
    quoted: message,
  },
);
```

#### Hydrated Template

```javascript
sock.sendMessage(
  jid,
  {
    title: " Hello",
    image: {
      url: "./path/to/image.jpg",
    },
    caption: " Template!",
    footer: "@vltcs/baileys",
    templateButtons: [
      {
        text: "?? Tap Here",
        id: "#Order",
      },
      {
        text: " Source",
        url: "https://github.com/cv3inx/baileys",
      },
      {
        text: " Call",
        call: "628123456789",
      },
    ],
  },
  {
    quoted: message,
  },
);
```

### Sending Payment Messages

#### Invite Payment

```javascript
sock.sendMessage(jid, {
  paymentInviteServiceType: 3, // 1, 2, or 3
});
```

#### Invoice

> [!NOTE]
> Invoice message are not supported yet.

```javascript
sock.sendMessage(jid, {
  image: {
    url: "./path/to/image.jpg",
  },
  invoiceNote: " Invoice",
});
```

#### Order

```javascript
sock.sendMessage(
  chat,
  {
    orderText: " Order",
    thumbnail: fs.readFileSync("./path/to/image.jpg"), // --- Must in buffer format
  },
  {
    quoted: message,
  },
);
```

#### Request Payment

```javascript
sock.sendMessage(jid, {
  text: " Request Payment",
  requestPaymentFrom: "0@s.whatsapp.net",
});
```

### Other Message Options

#### AI Icon

> [!NOTE]
> It only works in private chat (`@s.whatsapp.net`).

```javascript
sock.sendMessage(
  jid,
  {
    image: {
      url: "./path/to/image.jpg",
    },
    caption: " With AI icon!",
    ai: true,
  },
  {
    quoted: message,
  },
);
```

#### Ephemeral

> [!NOTE]
> Wrap message into `ephemeralMessage`

```javascript
sock.sendMessage(jid, {
  image: {
    url: "./path/to/image.jpg",
  },
  caption: " Ephemeral",
  ephemeral: true,
});
```

#### External Ad Reply

> [!NOTE]
> Add an ad thumbnail to messages (may not be displayed on some WhatsApp versions).

```javascript
sock.sendMessage(
  jid,
  {
    text: " External Ad Reply",
    externalAdReply: {
      title: " Did you know?",
      body: " I dont know",
      thumbnail: fs.readFileSync("./path/to/image.jpg"), // --- Must in buffer format
      largeThumbnail: false, // --- Or true for bigger thumbnail
      url: "https://github.com/cv3inx/baileys", // --- Optional, used for WhatsApp internal thumbnail caching and direct URL
    },
  },
  {
    quoted: message,
  },
);
```

#### Group Status

> [!NOTE]
> It only works in group chat (`@g.us`)

```javascript
sock.sendMessage(jid, {
  image: {
    url: "./path/to/image.jpg",
  },
  caption: " Group Status!",
  groupStatus: true,
});
```

#### Lottie Sticker

> [!NOTE]
> Wrap message into `lottieStickerMessage`

```javascript
sock.sendMessage(jid, {
  sticker: {
    url: "./path/to/sticker.webp",
  },
  isLottie: true,
});
```

#### Raw

```javascript
sock.sendMessage(
  jid,
  {
    extendedTextMessage: {
      text: " Built manually from scratch using the raw WhatsApp proto structure",
      contextInfo: {
        externalAdReply: {
          title: "@vltcs/baileys",
          thumbnail: fs.readFileSync("./path/to/image.jpg"),
          sourceApp: "whatsapp",
          showAdAttribution: true,
          mediaType: 1,
        },
      },
    },
    raw: true,
  },
  {
    quoted: message,
  },
);
```

#### Secure Meta Service Label

```javascript
sock.sendMessage(jid, {
  text: " Just a label!",
  secureMetaServiceLabel: true,
});
```

#### Spoiler

> [!NOTE]
> Wrap message into `spoilerMessage`

```javascript
sock.sendMessage(jid, {
  image: {
    url: "./path/to/image.jpg",
  },
  caption: " Spoiler",
  spoiler: true,
});
```

#### View Once

> [!NOTE]
> Wrap message into `viewOnceMessage`

```javascript
sock.sendMessage(jid, {
  image: {
    url: "./path/to/image.jpg",
  },
  caption: " View Once",
  viewOnce: true,
});
```

#### View Once V2

> [!NOTE]
> Wrap message into `viewOnceMessageV2`

```javascript
sock.sendMessage(jid, {
  image: {
    url: "./path/to/image.jpg",
  },
  caption: " View Once V2",
  viewOnceV2: true,
});
```

#### View Once V2 Extension

> [!NOTE]
> Wrap message into `viewOnceMessageV2Extension`

```javascript
sock.sendMessage(jid, {
  image: {
    url: "./path/to/image.jpg",
  },
  caption: " View Once V2 Extension",
  viewOnceV2Extension: true,
});
```

### Modify Messages

#### Delete Messages

```javascript
sock.sendMessage(jid, {
  delete: message.key,
});
```

#### Edit Messages

```javascript
// --- Edit plain text
sock.sendMessage(jid, {
  text: " I mean, nice!",
  edit: message.key,
});

// --- Edit media messages caption
sock.sendMessage(jid, {
  caption: " I mean, here is the image!",
  edit: message.key,
});
```

### Additional Contents

#### Find User ID (JID|PN/LID)

> [!NOTE]
> The ID must contain numbers only (no +, (), or -) and must include the country code with WhatsApp ID format.

```javascript
// --- PN (Phone Number)
const phoneNumber = "6281111111111@s.whatsapp.net";

const ids = await sock.findUserId(phoneNumber);

console.log(" Got user ID", ":", ids);

// --- LID (Local Identifier)
const lid = "43411111111111@lid";

const ids = await sock.findUserId(lid);

console.log(" Got user ID", ":", ids);

// --- Output
// {
// phoneNumber: '6281111111111@s.whatsapp.net',
// lid: '43411111111111@lid'
// }
// --- Output when failed
// {
// phoneNumber: '6281111111111@s.whatsapp.net',
// lid: undefined
// }
// --- Same output shape regardless of input type
```

#### Request Custom Pairing Code

> [!NOTE]
> The phone number must contain numbers only (no +, (), or -) and must include the country code.

```javascript
const phoneNumber = "6281111111111";
const customPairingCode = "STARFALL";

await sock.requestPairingCode(phoneNumber, customPairingCode);

console.log(" Pairing code", ":", customPairingCode);
```

#### Image Processing

> [!NOTE]
> Automatically use available image processing library: `sharp`, `@napi-rs/image`, or `jimp`

```javascript
import { getImageProcessingLibrary } from "@vltcs/baileys";
import { readFile } from "fs/promises";

const lib = await getImageProcessingLibrary();

const bufferOrFilePath = "./path/to/image.jpg";
const width = 512;

let output;

// --- If sharp installed
if (lib.sharp?.default) {
  const img = lib.sharp.default(bufferOrFilePath);

  output = await img.resize(width).jpeg({ quality: 80 }).toBuffer();
}

// --- If @napi-rs/image installed
else if (lib.image?.Transformer) {
  // --- Must in buffer format
  const inputBuffer = Buffer.isBuffer(bufferOrFilePath)
    ? bufferOrFilePath
    : await readFile(bufferOrFilePath);

  const img = new lib.image.Transformer(inputBuffer);

  output = await img.resize(width, undefined, 0).jpeg(50);
}

// --- If jimp installed
else if (lib.jimp?.Jimp) {
  const img = await lib.jimp.Jimp.read(bufferOrFilePath);

  output = await img
    .resize({ w: width, mode: lib.jimp.ResizeStrategy.BILINEAR })
    .getBuffer("image/jpeg", { quality: 50 });
}

// --- Fallback
else {
  throw new Error("No image processing available");
}

console.log(" Process completed!");
console.dir(output, { depth: null });
```

#### Newsletter Management

```javascript
// --- Create a new one
sock.newsletterCreate("@vltcs/baileys", " Fresh updates weekly");

// --- Get info
const metadata = sock.newsletterMetadata("1231111111111@newsletter");
console.dir(metadata, { depth: null });

// --- Get subscribers count
const subscribers = await sock.newsletterSubscribers(
  "1231111111111@newsletter",
);
console.dir(subscribers, { depth: null });

// --- Follow and Unfollow
sock.newsletterFollow("1231111111111@newsletter");
sock.newsletterUnfollow("1231111111111@newsletter");

// --- Mute and Unmute
sock.newsletterMute("1231111111111@newsletter");
sock.newsletterUnmute("1231111111111@newsletter");

// --- Demote admin
sock.newsletterDemote(
  "1231111111111@newsletter",
  "6281111111111@s.whatsapp.net",
);

// --- Change owner
sock.newsletterChangeOwner(
  "1231111111111@newsletter",
  "6281111111111@s.whatsapp.net",
);

// --- Update newsletter
sock.newsletterUpdate("1231111111111@newsletter", {
  name: "@vltcs/baileys",
});

// --- Change name
sock.newsletterUpdateName("1231111111111@newsletter", " @vltcs/baileys");

// --- Change description
sock.newsletterUpdateDescription(
  "1231111111111@newsletter",
  " Fresh updates weekly",
);

// --- Change photo
sock.newsletterUpdatePicture("1231111111111@newsletter", {
  url: "path/to/image.jpg",
});

// --- Remove photo
sock.newsletterRemovePicture("1231111111111@newsletter");

// --- React to a message
sock.newsletterReactMessage("1231111111111@newsletter", "100", "");

// --- Get admin count
const count = await sock.newsletterAdminCount("1231111111111@newsletter");

// --- Get all subscribed newsletters
const newsletters = await sock.newsletterSubscribed();
console.dir(newsletters, { depth: null });

// --- Fetch newsletter messages
const messages = sock.newsletterFetchMessages(
  "jid",
  "1231111111111@newsletter",
  50,
  0,
  0,
);
console.dir(messages, { depth: null });

// --- Delete newsletter
sock.newsletterDelete("1231111111111@newsletter");
```

#### Group Management

```javascript
// --- Create a new one and add participants using their JIDs
const group = sock.groupCreate("@vltcs/baileys", [
  "628123456789@s.whatsapp.net",
]);
console.dir(group, { depth: null });

// --- Get info
const metadata = await sock.groupMetadata(jid);
console.dir(metadata, { depth: null });

// --- Get group invite code
const inviteCode = await sock.groupInviteCode(jid);
console.dir(inviteCode, { depth: null });

// --- Revoke invite link
sock.groupRevokeInvite(jid);

// --- Accept group invite
sock.groupAcceptInvite(inviteCode);

// --- Leave group
sock.groupLeave(jid);

// --- Add participants
sock.groupParticipantsUpdate(jid, ["628123456789@s.whatsapp.net"], "add");

// --- Remove participants
sock.groupParticipantsUpdate(jid, ["628123456789@s.whatsapp.net"], "remove");

// --- Promote to admin
sock.groupParticipantsUpdate(jid, ["628123456789@s.whatsapp.net"], "promote");

// --- Demote from admin
sock.groupParticipantsUpdate(jid, ["628123456789@s.whatsapp.net"], "demote");

// --- Accept join requests
sock.groupRequestParticipantsUpdate(
  jid,
  ["628123456789@s.whatsapp.net"],
  "approve",
);

// --- Change name
sock.groupUpdateSubject(jid, " @vltcs/baileys");

// --- Change description
sock.groupUpdateDescription(jid, "Updated description");

// --- Change photo
sock.updateProfilePicture(jid, {
  url: "path/to/image.jpg",
});

// --- Remove photo
sock.removeProfilePicture(jid);

// --- Set group as admin only for chatting
sock.groupSettingUpdate(jid, "announcement");

// --- Set group as open to all for chatting
sock.groupSettingUpdate(jid, "not_announcement");

// --- Set admin only can edit group info
sock.groupSettingUpdate(jid, "locked");

// --- Set all participants can edit group info
sock.groupSettingUpdate(jid, "unlocked");

// --- Set admin only can add participants
sock.groupMemberAddMode(jid, "admin_add");

// --- Set all participants can add participants
sock.groupMemberAddMode(jid, "all_member_add");

// --- Enable or disable temporary messages with seconds format
sock.groupToggleEphemeral(jid, 86400);

// --- Disable temporary messages
sock.groupToggleEphemeral(jid, 0);

// --- Enable or disable membership approval mode
sock.groupJoinApprovalMode(jid, "on");
sock.groupJoinApprovalMode(jid, "off");

// --- Get all groups metadata
const groups = await sock.groupFetchAllParticipating();
console.dir(groups, { depth: null });

// --- Get pending join requests
const requests = await sock.groupRequestParticipantsList(jid);
console.dir(requests, { depth: null });

// --- Get group info from link
const group = await sock.groupGetInviteInfo("ABC123456789");
console.log(" Got group info from invite code", ":", group);

// --- Update bot member label
sock.updateMemberLabel(jid, "@vltcs/baileys");
```

#### Community Management

```javascript
// --- Create a new one and add description
const community = await sock.communityCreate(
  "@vltcs/baileys",
  " Fresh updates weekly",
);
console.dir(community, { depth: null });

// --- Create a subgroup for community and add participants using their JIDs
const group = await sock.communityCreateGroup(
  " Announcements",
  ["628123456789@s.whatsapp.net"],
  communityJid,
);

// --- Link an existing group
sock.communityLinkGroup(groupJid, communityJid);

// --- Unlink an existing group
sock.communityUnlinkGroup(groupJid, communityJid);

// --- Get info
const metadata = await sock.communityMetadata(jid);
console.dir(metadata, { depth: null });

// --- Get community invite code
const inviteCode = await sock.communityInviteCode(jid);
console.dir(inviteCode, { depth: null });

// --- Revoke invite link
sock.communityRevokeInvite(jid);

// --- Accept community invite
sock.communityAcceptInvite(inviteCode);

// --- Leave community
sock.communityLeave(jid);

// --- Accept join requests
sock.communityRequestParticipantsUpdate(
  jid,
  ["628123456789@s.whatsapp.net"],
  "approve",
);

// --- Change name
sock.communityUpdateSubject(jid, " @vltcs/baileys");

// --- Change description
sock.communityUpdateDescription(jid, "Updated description");

// --- Set community as admin only for chatting
sock.communitySettingUpdate(jid, "announcement");

// --- Set community as open to all for chatting
sock.communitySettingUpdate(jid, "not_announcement");

// --- Set admin only can edit community info
sock.communitySettingUpdate(jid, "locked");

// --- Set all participants can edit community info
sock.communitySettingUpdate(jid, "unlocked");

// --- Set admin only can add participants
sock.communityMemberAddMode(jid, "admin_add");

// --- Set all participants can add participants
sock.communityMemberAddMode(jid, "all_member_add");

// --- Enable or disable temporary messages with seconds format
sock.communityToggleEphemeral(jid, 86400);

// --- Disable temporary messages
sock.communityToggleEphemeral(jid, 0);

// --- Enable or disable membership approval mode
sock.communityJoinApprovalMode(jid, "on");
sock.communityJoinApprovalMode(jid, "off");

// --- Get all communities metadata
const communities = await sock.communityFetchAllParticipating();
console.dir(communities, { depth: null });

// --- Get all community linked groups
const linked = await sock.communityFetchLinkedGroups(jid);
console.dir(linked, { depth: null });

// --- Get pending join requests
const requests = await sock.communityRequestParticipantsList(jid);
console.dir(requests, { depth: null });

// --- Get community info from link
const community = await sock.communityGetInviteInfo("ABC123456789");
console.log(" Got community info from invite code", ":", community);
```

#### Profile Management

```javascript
// --- Get user profile picture
const url = await sock.profilePictureUrl(jid, "image");
console.log(" Got user profile url", url);

// --- Update profile picture
sock.updateProfilePicture(jid, buffer);
sock.updateProfilePicture(jid, { url });

// --- Remove profile picture
sock.removeProfilePicture(jid);

// --- Update profile name
sock.updateProfileName("My Name");

// --- Update profile status
sock.updateProfileStatus("Available");

// --- Presence
sock.sendPresenceUpdate("available", jid);
sock.presenceSubscribe(jid);

// --- Read receipts
sock.readMessages([message.key]);
sock.sendReceipt(jid, participant, [messageId], "read");

// --- Block user
sock.updateBlockStatus(jid, "block");

// --- Unblock user
sock.updateBlockStatus(jid, "unblock");

// --- Fetch blocklist
const blocked = await sock.fetchBlocklist();
console.dir(blocked, { depth: null });

// --- Modify chats
sock.chatModify(
  {
    archive: true,
    lastMessageOrig: message,
    lastMessage: message,
  },
  jid,
);

// --- Star messages
sock.star(jid, [{ id: messageId, fromMe: true }], true);

// --- Contact
sock.addOrEditContact(jid, { displayName: "Starseed" });
sock.removeContact(jid);

// --- Label
sock.addChatLabel(jid, labelId);
sock.removeChatLabel(jid, labelId);
sock.addMessageLabel(jid, messageId, labelId);

// --- App state sync
sock.resyncAppState(["regular", "critical_block"], true);

// --- Get business profile
const profile = await sock.getBusinessProfile(jid);
console.dir(profile, { depth: null });
```

#### Business Management

```javascript
// --- Create a new product
const product = await sock.productCreate({
  name: " Starseed (Premium)",
  description: "Get a full version of Starseed!",
  price: 100000,
  currency: "IDR",
  originCountryCode: "ID",
  images: [
    bufferImage,
    {
      url: "./path/to/image.jpg",
    },
  ],
});
console.dir(product, { depth: null });

// --- Update product
await sock.productUpdate(productId, {
  name: " Starseed (Premium)",
  description: "Get a full version of Starseed with more features!",
  price: 75000,
  currency: "IDR",
  images: [
    {
      url: "./path/to/image.jpg",
    },
  ],
});

// --- Delete product
sock.productDelete([productId]);

// --- Get catalog info
const { products, nextPageCursor } = await sock.getCatalog({
  jid: "628123456789@s.whatsapp.net",
  limit: 10,
});

// --- Get collections
const collections = await sock.getCollections(
  "628123456789@s.whatsapp.net",
  10,
);
console.dir(collections, { depth: null });

// --- Get order info
const order = await sock.getOrderDetails(orderId, tokenBase64);
console.dir(order, { depth: null });

// --- Update business profile
await sock.updateBusinessProfile({
  address: "Jakarta, Indonesia",
  description: " Official Starseed Store",
  websites: ["https://github.com/cv3inx/baileys"],
  email: "more-more@gmail.com",
  hours: {
    timezone: "Asia/Jakarta",
    days: [{ day: "mon", mode: "open_24h" }],
  },
});

// --- Update cover
sock.updateCoverPhoto({
  url: "./path/to/image.jpg",
});

// --- Remove cover
sock.removeCoverPhoto(coverId);

// --- Update quick replies
sock.addOrEditQuickReply({
  shortcut: "hello",
  message: "Hello from business account",
});

// --- Remove quick reply
sock.removeQuickReply(timestamp);
```

##### Chat Assignments

On a WhatsApp Business account with chat assignment enabled, use `getAgents()` to list agents and `assignChat()` to assign a conversation.

```javascript
const [agent] = await sock.getAgents();
if (agent) {
  await sock.assignChat(jid, agent);
}
```

Use `getChatAssignment(jid)` to read the current assignment and `unassignChat(jid)` to clear it. Listen for `chat-assignment.update` to track changes.

#### Privacy Management

```javascript
// --- Update last seen privacy
sock.updateLastSeenPrivacy("all");
sock.updateLastSeenPrivacy("contacts");
sock.updateLastSeenPrivacy("contact_blacklist");
sock.updateLastSeenPrivacy("nobody");

// --- Update online privacy
sock.updateOnlinePrivacy("all");
sock.updateOnlinePrivacy("match_last_seen");

// --- Update profile picture privacy
sock.updateProfilePicturePrivacy("contacts");

// --- Update status privacy
sock.updateStatusPrivacy("contacts");

// --- Update read receipts privacy
sock.updateReadReceiptsPrivacy("all");
sock.updateReadReceiptsPrivacy("none");

// --- Update groups add privacy
sock.updateGroupsAddPrivacy("all");
sock.updateGroupsAddPrivacy("contacts");

// --- Update messages privacy
sock.updateMessagesPrivacy("all");
sock.updateMessagesPrivacy("contacts");
sock.updateMessagesPrivacy("nobody");

// --- Update call privacy
sock.updateCallPrivacy("everyone");

// --- Update default disappearing mode
sock.updateDefaultDisappearingMode(86400);

// --- Update link previews privacy
sock.updateDisableLinkPreviewsPrivacy(true);
```

The methods above use plain IQ stanzas. The ones below go through MEX and expose settings the IQ API does not cover. **[NEW]**

> [!NOTE]
> MEX feature and setting values are lowercase and case-sensitive on the wire.
>
> Features: `last`, `online`, `profile`, `status`, `readreceipts`, `groupadd`, `groupcreation`, `calladd`, `defense`.
> Settings: `all`, `contacts`, `contact_blacklist`, `none` — except `online` (`all` | `match_last_seen`), `calladd` (`all` | `contacts` | `known`), and `defense` (`off` | `on_standard`).

```javascript
// --- Read every privacy setting for your own account
const settings = await sock.getPrivacySettings(sock.user.id);

// --- Change a privacy setting
await sock.setPrivacySetting("last", "contacts");
await sock.setPrivacySetting("defense", "on_standard");

// --- Manage the allow/deny list attached to a setting
await sock.getPrivacyContactList("groupadd", "contact_blacklist");
await sock.updatePrivacyContactList("groupadd", "contact_blacklist", [
  "6281111111111@s.whatsapp.net",
]);

// --- About text (your own, and other people's)
await sock.updateTextStatus("Available for chats ");
const abouts = await sock.getTextStatusList(["6281111111111@s.whatsapp.net"]);

// --- Only return About texts newer than a timestamp
await sock.getTextStatusList(jids, Date.now() - 24 * 60 * 60 * 1000);

// --- Verify a JID is reachable before opening a chat
const check = await sock.contactIntegrityQuery([
  "6281111111111@s.whatsapp.net",
]);
const bizCheck = await sock.bizIntegrityQuery(["6281111111111@s.whatsapp.net"]);

// --- Profile picture
const info = await sock.fetchUserPictureInfo("6281111111111@s.whatsapp.net");
await sock.setProfilePictureMex(imageBase64, "image"); // full resolution
await sock.setProfilePictureMex(imageBase64, "preview"); // thumbnail

// --- Linked social profiles (FB & IG)
await sock.linkedProfilesSet([{ type: "IG", username: "someone" }]);
await sock.linkedProfilesUpdate([{ type: "IG", showOnProfile: true }]);
await sock.linkedProfilesRemove(["IG"]);

// --- Trusted devices
const devices = await sock.getTrustedDevices();
await sock.addTrustedDevice(deviceId, "My Laptop");
await sock.untrustTrustedDevice(deviceId);
await sock.deleteTrustedDevice(deviceId);

// --- Misc
await sock.fetchMobileConfig();
await sock.migrateBlocklistLid(["6281111111111@s.whatsapp.net"]);

// --- Raw query IDs, if you need to build a query yourself
sock.PRIVACY_MEX_IDS;
```

#### Username Management

WhatsApp usernames (`@username`) let people be found without sharing a phone number. **[NEW]**

> [!NOTE]
> Usernames are looked up over USync, while your own username is managed over MEX. Pass the username **without** the leading `@` — a leading `@` is stripped for you.

```javascript
// --- Look up accounts by username
const results = await sock.onWhatsAppUsername("someusername");

console.log(" Got user", ":", results);

// --- Output
// [
// {
// username: 'someusername',
// jid: '43411111111111@lid',
// exists: true
// }
// ]

// --- Look up several at once, with a PIN for protected usernames
await sock.onWhatsAppUsername("someusername", {
  username: "protectedname",
  usernameKey: "1234",
});

// --- Fetch the username of one or more JIDs
const usernames = await sock.fetchUsername("6281111111111@s.whatsapp.net");

console.log(" Got username", ":", usernames);

// --- Output
// [
// {
// jid: '6281111111111@s.whatsapp.net',
// username: 'someusername'
// }
// ]
// --- username is undefined when the account has none set
```

Managing your own username is a two-step flow — check availability first, then claim it with the `session_id` returned by the check.

```javascript
// --- Step 1: check availability
const check = await sock.checkUsername("myusername");

if (!check.available) {
  console.log(" Taken. Try", ":", check.suggestions);
  console.log(" Rejected because", ":", check.rejectionReasons);
  return;
}

// --- Step 2: claim it, reusing the session_id from the check
await sock.setUsername("myusername", {
  sessionId: check.session_id,
});

// --- Claim one of the server's suggestions
await sock.setUsername(check.suggestions[0], {
  source: "SUGGESTION",
  sessionId: check.session_id,
});

// --- Claim with a PIN protecting it
await sock.setUsername("myusername", {
  pin: "1234",
});

// --- Read your own username
const mine = await sock.getMyUsername();

// --- Change or remove the PIN
await sock.setUsernamePin("1234");
await sock.setUsernamePin(null);

// --- Remove your username entirely
await sock.deleteUsername();
```

#### USync Queries

USync fetches user data in bulk. Chain the protocols you need onto a single query. **[NEW]**

```javascript
import { USyncQuery, USyncUser } from "@vltcs/baileys";

// --- Business profile, profile picture, and About text in one round trip
const query = new USyncQuery()
  .withBusinessProtocol()
  .withPictureProtocol("preview")
  .withTextStatusProtocol()
  .withUser(new USyncUser().withId("6281111111111@s.whatsapp.net"));

const result = await sock.executeUSyncQuery(query);

console.log(" Got data", ":", result.list);

// --- Device feature flags
const features = new USyncQuery()
  .withFeatureProtocol(["voip", "encrypt_v2"])
  .withUser(new USyncUser().withId("6281111111111@s.whatsapp.net"));

await sock.executeUSyncQuery(features);
```

| Protocol                                  | Returns                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `withBusinessProtocol(profileVersion?)`   | Verified name and level, business hours, address, catalog and cart flags    |
| `withPictureProtocol(type?)`              | Picture `id`, `directPath`, and `hash` — `'image'` (default) or `'preview'` |
| `withTextStatusProtocol()`                | About `text`, `emoji`, `setAt`, and `expiresAt`                             |
| `withSidelistProtocol(useLidAddressing?)` | Side-list entries, returned in `result.sideList`                            |
| `withFeatureProtocol(features?)`          | Device feature flags — defaults to all known features                       |

The query result also carries per-protocol diagnostics:

```javascript
const result = await sock.executeUSyncQuery(query);

result.list; // matched users
result.sideList; // side-list users, when the sidelist protocol was requested
result.errors; // { [protocol]: { errorCode, errorText, errorBackoff } }
result.refresh; // { [protocol]: seconds } — how long the response stays cacheable

// A contact who blocked you is flagged instead of throwing
result.list[0].isBlockedByContact;
```

> [!TIP]
> When `result.errors` carries an `errorBackoff`, wait at least that many seconds before repeating the same protocol — otherwise the server keeps rejecting it.

#### Interoperability (BirdyChat & Haiket)

Chat with users on third-party platforms that WhatsApp has opened up to. **[NEW]**

```javascript
// --- List the integrators the server offers
const integrators = await sock.fetchIntegrators();

console.log(" Got integrators", ":", integrators);

// --- Opt in (accepts the interop TOS and opts in, in one call)
await sock.initInterop();

// --- Or opt in and out manually
await sock.acceptInteropTOS();
await sock.optInIntegrators([sock.INTEGRATOR_BIRDYCHAT]);
await sock.optOutIntegrators([sock.INTEGRATOR_HAIKET]);

// --- Resolve an interop identifier into a JID
const user = await sock.resolveInteropUser("someone@example.com");
const users = await sock.resolveInteropUsers(["6281111111111"]);

// --- Interop groups
await sock.createInteropGroup(subject, participants);
await sock.addParticipantsToInteropGroup(groupJid, participants);
await sock.queryInteropGroupInfo(groupJid);
await sock.leaveInteropGroup(groupJid);

// --- Moderation & privacy
await sock.blockInteropUser(jid);
await sock.unblockInteropUser(jid);
await sock.reportInteropSpam(jid);
await sock.trustInteropContact(jid);
await sock.getReachabilitySettings();
await sock.queryInteropPrivacySettings();
await sock.updateInteropPrivacySetting(feature, setting);

// --- Force a fresh Signal session on the next send
await sock.resetInteropSession(jid);
```

> [!NOTE]
> `INTEGRATOR_BIRDYCHAT` identifies users by email, `INTEGRATOR_HAIKET` by phone number.

#### Account Security (Password & Passkey)

Account-level password and passkey (FIDO2 / WebAuthn) management. **[NEW]**

> [!CAUTION]
> These change the security settings of the WhatsApp account itself, not just this session. Losing a password or passkey you set here can lock you out of the account.

```javascript
// --- Password
const { has_password } = await sock.hasPassword();
await sock.setPassword("my-secure-password");
await sock.setPassword("new-password", "old-password");
await sock.checkPassword("my-secure-password");
await sock.deletePassword("my-secure-password");

// --- Passkey
const exists = await sock.passkeyExists();
const list = await sock.passkeyListExists();
const challenge = await sock.passkeyRequestChallenge();
await sock.passkeyVerifyChallenge(
  credentialId,
  authenticatorData,
  clientDataJson,
  signature,
);
await sock.passkeyDelete(credentialId);

// --- Contacts backup
await sock.contactsUpload(contacts);
await sock.contactsBackup(contacts);
await sock.contactsBackupQuery();
await sock.selfContactsQuery();

// --- Misc account
await sock.getWaMeLink();
await sock.userCountryCodeGet();
await sock.removeAccountReachoutTimelock();
await sock.fetchUserNoticesById(noticeIds);

// --- Raw query IDs
sock.REGISTRATION_MEX_IDS;
```

#### Managed Accounts & Payments

Parental / family account linking, payments passkey, and UPI onboarding. **[NEW]**

```javascript
// --- Managed (supervised) accounts
await sock.managedAccountQuery(jid);
await sock.managedAccountInitiateLinking("6281111111111");
await sock.managedAccountValidateLinking(linkingToken, sponsorJid);
await sock.managedAccountAcceptLinking(linkingToken);
await sock.managedAccountCompleteLinking(linkingToken);
await sock.managedAccountRevokeLinking(sponsoredJid);
await sock.managedAccountSyncActivities(jid);
await sock.managedAccountUpdatePin(pin);

// --- Payments passkey
await sock.paymentsPasskeyHasCredential();
await sock.paymentsPasskeyEnrollChallenge();
await sock.paymentsPasskeyEnrollVerify(credential);
await sock.paymentsPasskeyToggleOn();
await sock.paymentsPasskeyToggleOff();
await sock.paymentsIsAccountRecoverable();

// --- UPI onboarding (India)
await sock.upiSendOtp(phoneNumber);
await sock.upiVerifyOtp(phoneNumber, otp);

// --- Raw query IDs
sock.MANAGED_ACCOUNT_MEX_IDS;
```

#### HTTPS GraphQL (Meta AI & Imagine)

Meta AI, Imagine, events, and payments run over HTTPS GraphQL rather than the WebSocket. **[NEW]**

> [!IMPORTANT]
> These calls need an ACS access token. `acquireAccessToken()` fetches one for you on the first call (nonce → exchange) and caches it, so you normally do not have to do anything. Pass your own with `setAccessToken()` if you already have one.

```javascript
// --- Token handling (optional — acquired on demand otherwise)
await sock.acquireAccessToken();
sock.setAccessToken(token);
sock.setWamoAuth(auth, host);

// --- Meta AI memory
await sock.metaAiMemoryQuery();
await sock.metaAiMemoryDelete(memoryId);
await sock.metaAiMemoryDeleteAll();
await sock.metaAiMemoryOptOutStatus();
await sock.metaAiMemoryOptOutUpdate(true);

// --- Imagine (image & video generation)
await sock.imagineIntents("a cat wearing sunglasses");
await sock.imagineEdit(imageId, "make it night time");
await sock.imagineExpand(imageId, "left");
await sock.imagineGenerateAnimate(imageId);
await sock.imagineVideoStatus(jobId);

// --- AI personas
await sock.aiHomeFetchUserCreatedPersonas();
await sock.aiCreationUpdatePersona(botId, updates);
await sock.aiCreationDeletePersona(botId);

// --- Raw executors, for queries not wrapped above
await sock.executeWWWGraphQL(docId, variables, token, dataPath);
await sock.executeFacebookGraphQL(docId, variables, token, dataPath);
await sock.executeWamoGraphQL(docId, variables, wamoAuth, dataPath, wamoHost);

// --- Raw doc ID dictionaries
sock.WWW_GQL_IDS;
sock.FACEBOOK_GQL_IDS;
sock.WAMO_GQL_IDS;
sock.CLIENT_PERSIST_GQL_IDS;
```

> [!WARNING]
> These calls leave the WhatsApp WebSocket and hit Meta's HTTPS endpoints directly. They have no built-in timeout, so wrap them in your own if a hung request would stall your bot.

#### Events

```javascript
sock.ev.on("connection.update", (update) => {});
sock.ev.on("creds.update", (update) => {});
sock.ev.on("messaging-history.set", (update) => {});
sock.ev.on("messaging-history.status", (update) => {});
sock.ev.on("chats.upsert", (update) => {});
sock.ev.on("chats.update", (update) => {});
sock.ev.on("chats.delete", (update) => {});
sock.ev.on("chats.lock", (update) => {});
sock.ev.on("lid-mapping.update", (update) => {});
sock.ev.on("presence.update", (update) => {});
sock.ev.on("contacts.upsert", (update) => {});
sock.ev.on("contacts.update", (update) => {});
sock.ev.on("messages.delete", (update) => {});
sock.ev.on("messages.update", (update) => {});
sock.ev.on("messages.media-update", (update) => {});
sock.ev.on("messages.upsert", (update) => {});
sock.ev.on("messages.reaction", (update) => {});
sock.ev.on("message-receipt.update", (update) => {});
sock.ev.on("groups.upsert", (update) => {});
sock.ev.on("groups.update", (update) => {});
sock.ev.on("group-participants.update", (update) => {});
sock.ev.on("group.join-request", (update) => {});
sock.ev.on("group.member-tag.update", (update) => {});
sock.ev.on("blocklist.set", (update) => {});
sock.ev.on("blocklist.update", (update) => {});
sock.ev.on("call", (update) => {});
sock.ev.on("labels.edit", (update) => {});
sock.ev.on("labels.association", (update) => {});
sock.ev.on("newsletter.reaction", (update) => {});
sock.ev.on("newsletter.view", (update) => {});
sock.ev.on("newsletter.status", (update) => {}); // [NEW]
sock.ev.on("newsletter-participants.update", (update) => {});
sock.ev.on("newsletter-settings.update", (update) => {});
sock.ev.on("settings.update", (update) => {});
```

##### `newsletter.status`

Fires for channel (newsletter) posts pushed by the server, carrying the post content alongside its engagement counters. **[NEW]**

```javascript
sock.ev.on("newsletter.status", (update) => {
  console.log(" Newsletter post", ":", update);
});

// --- Output
// {
// id: '120111111111111111@newsletter',
// messageId: '3A4E0CA0AEF807976D5B',
// serverId: 42,
// timestamp: 1785923027,
// isSender: false,
// viewsCount: 128,
// responsesCount: 7,
// reactionCounts: [
// { code: '', count: 12 }
// ],
// meta: {
// editedAt: 1785923100,
// originalTimestamp: 1785923027
// },
// content: {
// type: 'text',
// message: { conversation: 'Hello from the channel!' }
// }
// }
```

`content.type` is one of `text`, `media` (with an extra `mediaType`), `reaction` (with a `code`), or `revoke`. It is `null` when the stanza carries only counter updates.

##### `call`

The call event now carries the full signalling payload. **[NEW]**

```javascript
sock.ev.on("call", ([call]) => {
  console.log(" Call", ":", call);
});
```

| Field                       | Present when                     | Description                                                  |
| --------------------------- | -------------------------------- | ------------------------------------------------------------ |
| `callKey`                   | `status: 'offer'`                | Raw SRTP key bytes, Signal-decrypted from the offer          |
| `audioCodecs`, `audioCodec` | `status: 'offer'`                | Offered audio codecs, one entry per sample rate              |
| `videoCodec`                | `status: 'offer'`                | Offered video codec                                          |
| `isLightweight`             | `status: 'offer'`                | Silent / wave-style group ring — no full ringing UX expected |
| `silenceReason`             | `status: 'offer'`                | Why the call was silenced                                    |
| `peerJid`                   | `status: 'waiting_room_request'` | Who is waiting in a call link's waiting room                 |
| `participants`              | `status: 'group_info'`           | Group call roster, with per-user devices                     |
| `muted`                     | `status: 'mute'`                 | Mute state of the peer                                       |
| `enabled`                   | `status: 'video_state'`          | Whether the peer's video is on                               |
| `state`                     | `status: 'peer_state'`           | Peer connection state                                        |
| `latencyMs`                 | `status: 'relaylatency'`         | Relay latency                                                |

`status` can also be a specific end-call reason instead of a bare `terminate`: `timeout`, `reject_do_not_disturb`, `mic_permission_denied`, `camera_permission_denied`, `remote_busy`, or `remote_offline`.

### Try the Bot

A fast, lightweight, and modular WhatsApp bot built with [@itsliaaa/baileys](https://www.npmjs.com/package/@itsliaaa/baileys).
Perfect for managing groups, moderating chats, and adding fun with quiz games and handy tools.

[@itsliaaa/starseed](https://github.com/itsliaaa/starseed#readme)

A lightweight yet powerful Baileys wrapper designed to simplify development while extending support for additional message types and WhatsApp features.

[@itsliaaa/starcore](https://www.npmjs.com/package/@itsliaaa/starcore)

### Fork Base

This project is a customized fork based on:

- [@itsliaaa/baileys (NPM)](https://www.npmjs.com/package/@itsliaaa/baileys)
- [itsliaaa/baileys (GitHub)](https://github.com/itsliaaa/baileys)
- [Baileys (WhiskeySockets)](https://github.com/WhiskeySockets/Baileys)

### Credits

This fork uses Protocol Buffer definitions maintained by [WPP Connect](https://github.com/wppconnect-team) via [`wa-proto`](https://github.com/wppconnect-team/wa-proto)

Full credit is attributed to the original maintainers and contributors of Baileys:

- [purpshell](https://github.com/purpshell)
- [jlucaso1](https://github.com/jlucaso1)
- [adiwajshing](https://github.com/adiwajshing)

This package includes enhancements and modifications originating from [Lia Wynn](https://github.com/itsliaaa) ([@itsliaaa/baileys](https://www.npmjs.com/package/@itsliaaa/baileys)), with additional production bot architecture optimizations and maintenance by [Zireku](https://github.com/Zireku).

Special thanks to [itsreimau](https://github.com/itsreimau) for the fix to the updateBlockStatus implementation.

> [!CAUTION]
> Modification, removal, or misrepresentation of these credits is strictly prohibited. Any redistribution or fork must preserve this section in its original form without exception.
