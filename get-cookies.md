# Get Fresh ESPN Cookies

Your current cookies are expired. Here's how to get fresh ones:

## Step 1: Get Fresh Cookies

1. **Open Chrome/Firefox** and go to https://fantasy.espn.com/
2. **Log in** with your ESPN account (SideBitchBen)
3. **Navigate to your league** - make sure you can see your teams
4. **Open Developer Tools**:
   - Press `F12` or `Ctrl+Shift+I` (Mac: `Cmd+Option+I`)
5. **Go to Application/Storage tab**:
   - Chrome: Click "Application" → "Storage" → "Cookies" → "https://fantasy.espn.com"
   - Firefox: Click "Storage" → "Cookies" → "https://fantasy.espn.com"
6. **Find and copy these cookies**:
   - `SWID` - looks like `{1524B4A8-E79C-4CD3-A4B4-A8E79CBCD314}`
   - `espn_s2` - long string with letters/numbers/symbols

## Step 2: Update Your .env File

Replace the old values in your `.env` file:

```bash
SWID="{paste-your-new-swid-here}"
ESPN_S2="paste-your-new-espn-s2-here"
```

## Step 3: Test Connection

```bash
cd ff25/backend
node test-espn.cjs
```

## Why Cookies Expire

ESPN cookies expire for security (usually every few weeks). This is normal and happens to everyone using the ESPN API.

---

**Once you have fresh cookies, we can connect to your real league data!**