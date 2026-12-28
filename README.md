# Bechedaw.com API

Express 5 + TypeScript + MongoDB API for Bechedaw.com, a community buy & sell
marketplace. The Next.js client is a separate repository.

- **Auth:** BetterAuth runs in the client. This API verifies its JWTs with the
  public key in the shared `jwks` collection, without calling the client, and
  reloads the user from MongoDB on every request, so role changes and bans
  apply at once. Password hashes live in BetterAuth's `account` collection, not
  in `users`.
- **Payments:** Stripe Checkout. Prices come from the database, and the webhook
  and the success page share one idempotent fulfilment. If two buyers pay for
  the same item, the second is refunded automatically.
- **Images:** signed direct uploads to Cloudinary. ID documents are stored
  privately and open through links that expire after 5 minutes.
- **Assistant:** Gemini reads the request, MongoDB finds the listings, and the
  reply is written from those rows only.

## Run locally

Needs Node 20+ and a MongoDB database. The client must be running for
signed-in requests, because it serves the JWT keys.

```bash
npm install
cp .env.example .env   # then fill it in
npm run db:indexes     # required: the unique indexes enforce business rules
npm run dev            # http://localhost:5000
```

| Script               | What it does                                    |
| -------------------- | ----------------------------------------------- |
| `npm run dev`        | Start with reload                               |
| `npm run typecheck`  | Type-check only                                 |
| `npm run build`      | Compile to `dist/`                              |
| `npm start`          | Run the compiled server                         |
| `npm run db:indexes` | Create the MongoDB indexes (safe to repeat)     |
| `npm run seed`       | Indexes + demo data (needs `SEED_PASSWORD`)     |

The seed creates `admin@`, `seller@`, `seller2@`, `pending.seller@`, `buyer@`
and `buyer2@example.com`, all with the password in `SEED_PASSWORD`. It copies
product photos to your Cloudinary account. Running it again replaces only the
documents it made. Seeded payments were never charged, so they can't be
refunded.

To receive Stripe webhooks locally, put the secret this prints in
`STRIPE_WEBHOOK_SECRET`:

```bash
stripe listen --forward-to localhost:5000/api/v1/payments/webhook
```

## Environment

| Variable                                                                  | Notes                                                       |
| ------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `MONGODB_URI`, `DB_NAME`                                                  | Same database as the client                                 |
| `CLIENT_URL`                                                              | Allowed origins, comma-separated; the first is the main URL |
| `BETTER_AUTH_URL`                                                         | Must equal the client's `BETTER_AUTH_URL`                   |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`    | Uploads                                                     |
| `STRIPE_SECRET_KEY`                                                       | Test mode key                                               |
| `STRIPE_WEBHOOK_SECRET`                                                   | Optional; the webhook answers 503 without it                |
| `GEMINI_API_KEY`, `GEMINI_MODEL`                                          | Optional; the assistant answers 503 without a key           |
| `PORT`, `NODE_ENV`                                                        | Local only                                                  |

## API

Everything is under `/api/v1`. Responses are
`{ success, message, data, meta? }`; errors are
`{ success: false, message, errors?: [{ path, message }] }`.

| Area           | Endpoints                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| Public         | `/health`, `/categories`, `/listings`, `/listings/featured`, `/listings/:id`, `/reviews/testimonials`, `/reviews/seller/:id`, `/ai/chat` |
| Signed in      | `/users/me`, `/notifications`, `/orders`, `/payments`, `/reviews`, `/seller-applications`, `/uploads/signature`, `/stats/user` |
| Seller         | `/listings/mine`, `POST/PATCH/DELETE /listings`, `/orders/sales`, `/orders/:id/ship`, `/stats/seller`      |
| Admin          | `/admin/{users,sellers,seller-applications,listings,categories,orders,payments,reviews}`, `/stats/admin`   |

## Deploy to Vercel

1. Import this repository and set the variables above for Production.
   `CLIENT_URL` and `BETTER_AUTH_URL` are the client's production URL.
2. Allow `0.0.0.0/0` in Atlas Network Access, since Vercel's IPs change.
3. Run `npm run db:indexes` (and `npm run seed` for demo data) against the
   production database.
4. In Stripe, add the webhook endpoint
   `https://<server>/api/v1/payments/webhook` with the events
   `checkout.session.completed`, `checkout.session.expired`,
   `checkout.session.async_payment_succeeded` and
   `checkout.session.async_payment_failed`. Set `STRIPE_WEBHOOK_SECRET` and
   redeploy.
5. Turn off Deployment Protection for production, or Stripe and browsers get
   a 401.
