# 008 spec: Website content admin (bonus)

Status: **done (approved by owner 2026-10-19 after their hand check on staging)**. Spec, plan and tasks were approved by the owner on 2026-10-17, including P1-P8. **Bonus** item: not promised in Plan 3 and can be cut if time runs short (`docs/roadmap.md`). Third feature of Milestone 2; builds on the home page from 007, the catalogue functions from 006 and the image upload from 002.

## Why
The owner wants to change what the home page shows without a developer: promotion banners with a picture, and a hand-picked row of featured products.

## Decisions (owner, 2026-10-17)
- D1: only the **owner** manages banners and featured products (same as products, categories and inquiries).
- D2: banners and featured products appear on the **home page only**.
- D3: 008 is built now, before 009.

## Proposed (owner to approve)
- P1: a banner has a title (required, up to 80 characters), optional subtitle (up to 200), an image (required), an optional link, an active flag and a sort order (a whole number; lower shows first). The title is also the image's alt text.
- P2: a banner link is either a path on this site (starts with one `/`, for example `/products` or `/categories/pipes`) or a full `https://` address. Nothing else (no `http:`, no `javascript:`, no `//host`). An outside link opens in a new tab.
- P3: banner images go into a **new public bucket `site-images`** (public read, owner writes only, JPEG/PNG/WebP, **up to 2 MB**, path `banners/<bannerId>/<uuid>.<ext>`), the same rules and uploader as product images. Suggested size: wide, about 1600 x 600 px. Changing or deleting a banner removes its old image file.
- P4: the home page shows up to **5 active banners** in sort order, as a row the visitor swipes or scrolls (CSS scroll-snap). No auto-rotation and no extra JavaScript library. With no active banner, the home page looks as it does now.
- P5: featured products: the owner picks products from the active product list and gives each a sort order. The home page shows up to **8**, with the same card as the catalogue (picture, name, price, in stock / out of stock). A featured product that is inactive or in an inactive category is **hidden** on the home page (not removed from the list), so it comes back when reactivated. With no featured product shown, the section is hidden.
- P6: banners can be deleted (they are not business records). Featured entries are removed, not deactivated. No audit-log entry for either (the audit log is for prices, stock and orders).
- P7: the home page content is cached for about 5 minutes like the catalogue, **but a save in the content admin refreshes it at once** (cache tag invalidated by the server action). Price and stock changes still take up to 5 minutes, as in 006.
- P8: one admin page `/admin/site` ("Website") with two parts: Banners (list, add, edit, delete, active on/off) and Featured products (list, add, remove, change order). In the nav for the owner only.

## User stories
- As the owner I add a banner with a picture, a title and a link, and see it on the home page right away.
- As the owner I switch a banner off, change its order or delete it.
- As the owner I choose up to 8 products to feature on the home page and set their order.
- As a visitor I see the banners and the featured products on the home page and open them.

## Acceptance criteria
- [x] The owner can add, edit, switch off/on and delete a banner, with a JPEG, PNG or WebP image up to 2 MB; a bad file, a missing title or image, or a bad link (P2) is refused with a message and saves nothing. (Browser on staging, task 4: no image, a `javascript:` link, a file over 2 MB and a GIF. A missing title: action unit tests and the table check only.)
- [x] Replacing or deleting a banner image removes the old file from `site-images`. (Browser, task 4; e2e, task 7.)
- [x] The owner can add an active product to the featured list once (a second add of the same product is refused), set its order and remove it. (Browser, task 5. The second add: the RLS test (23505) and the action unit test only, because the picker leaves featured products out.)
- [x] The home page shows up to 5 active banners and up to 8 visible featured products in sort order; inactive banners and hidden products (inactive product or category) never appear; with none, the sections are not shown and the page has no gaps. (Browser, task 6; RLS tests, task 2.)
- [x] A save in `/admin/site` shows on the home page on the next load, without waiting 5 minutes. (Browser, task 6; e2e, task 7. A change made straight in the database does not refresh it; see `docs/domain.md`.)
- [x] Anonymous visitors still get nothing from any table; they read banners and featured products only through two read-only functions that return public fields only. (RLS tests.)
- [x] Only an active owner can read the admin tables, write them, and write to `site-images`; branch_manager, cashier, online_staff, an inactive user and anonymous cannot. (RLS tests.)
- [x] `/admin/site` is in the nav for the owner only; other roles get the "not allowed" page; anonymous goes to the login page. (Browser, task 4; e2e for anonymous, task 7.)
- [x] Banner links render only as a site path or an `https://` address; a banner title or subtitle with HTML shows as text. (Database check, form check and the public row mapper, all tested; a title with `<b>` shown as text in the admin list in the browser. On the home page it is rendered as React text, which was not checked with HTML input in the browser.)
- [x] RLS integration tests cover every new table, function and the bucket as anonymous, each staff role and an inactive user. (`tests/rls/site_content.rls.test.ts`, 95 tests.)
- [x] Hand check by the owner on staging. (Owner confirmed with the approval, 2026-10-19; no findings reported.)

## Out of scope
- Banners or featured products on pages other than home (D2). Scheduling banners by date. Auto-rotating carousel. Image cropping or resizing in the browser. Editing the website text in `src/content/site.ts` from the admin (Q24 stays a file edit). Several images per product. Per-branch content. Urdu.

## Open questions
- Q26: real banner pictures and text for the demo (placeholders until the client supplies them).
