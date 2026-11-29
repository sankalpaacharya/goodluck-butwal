# When something breaks

In order:

1. **Change not showing?** Wait 5 minutes, reload. Check you pressed Save and the status is Published, not Draft.
2. **Can't see a menu?** Your role doesn't include it. Ask an admin.
3. **Won't publish?** Read the message. It names what's missing, usually alt text on an image.
4. **Won't delete a picture?** Something still uses it. The message says what. Remove it there first.
5. **Deleted one thing by mistake?** Check Archived first. Most deletes are just archiving.
6. **Site down or data wrong?** Do NOT fix the live database by hand. Ask a developer to check the D1 Time Travel options in `cloudflare.md` before anything is changed. No scheduled backup export exists.
7. **One image missing?** Upload it again in the admin under Images. If a developer needs the original, it is in the private `goodluck-media` R2 bucket.

Keep a copy of all secrets somewhere safe and offline. They are not in the database.
