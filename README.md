# Lunch Leaf — Next.js App

This is the Lunch Leaf website converted to a Next.js App Router project.

## Requirements

- Node.js 20.9 or newer
- npm

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Production build

```bash
npm run build
npm run start
```

## Project structure

```text
lunch-leaf-nextjs/
├── app/
│   ├── layout.tsx       # Root App Router layout and metadata
│   ├── page.tsx         # Lunch Leaf homepage
│   └── styles.css       # Original responsive stylesheet
├── public/
│   ├── app.js           # Existing browser-side preview interactions
│   └── assets/          # Add the referenced .webp image files here
├── next.config.ts
├── package.json
└── tsconfig.json
```

## Add the images

Copy the seven image files listed in `public/assets/README.txt` into `public/assets/`.
The original HTML upload referenced these image files, but they were not included with
this conversion, so they are not embedded in this project.

## Preview functionality and production notes

The existing `app.js` is loaded with Next.js `next/script` using `afterInteractive`.
It powers the local preview interactions for the basket, demo sign-in, booking modal,
guest/host preview portals, and slot management. Demo data is stored in browser
`localStorage`; it is not a production backend.

Google OAuth, live availability, server-side booking persistence, host authentication,
and a real payment gateway are not connected. The preview payment action only updates
a demo booking status in the current browser. Connect these features to secure server
APIs before accepting real customer bookings or payments.
