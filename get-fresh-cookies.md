# How to Get Fresh ESPN Cookies

Your ESPN cookies have expired. Here's how to get fresh ones:

## Method 1: Get Cookies from Browser (Recommended)

1. **Open your browser** and go to https://fantasy.espn.com/
2. **Log in** with your ESPN account
3. **Navigate to your league** (make sure you can see your teams/players)
4. **Open Developer Tools**:
   - Chrome/Edge: Press F12 or Ctrl+Shift+I (Cmd+Option+I on Mac)
   - Firefox: Press F12 or Ctrl+Shift+I (Cmd+Option+I on Mac)
5. **Go to the Application/Storage tab**:
   - Chrome: Click "Application" tab → "Cookies" → "https://fantasy.espn.com"
   - Firefox: Click "Storage" tab → "Cookies" → "https://fantasy.espn.com"
6. **Find these two cookies**:
   - `SWID` - Should look like `{1524B4A8-E79C-4CD3-A4B4-A8E79CBCD314}`
   - `espn_s2` - Long string with letters, numbers, and special characters
7. **Copy the values** (right-click → Copy Value)
8. **Update your .env file**:
   ```
   SWID="{paste-your-swid-here}"
   ESPN_S2="paste-your-espn-s2-here"
   ```

## Method 2: Use Username/Password (Alternative)

If cookies don't work, you can try using your ESPN login credentials:

1. **Update your .env file** with:
   ```
   espn_username=your_espn_username
   espn_password=your_espn_password
   ```

## Current Status

- ✅ League ID: 1000540 (correct)
- ❌ Cookies: Expired (ESPN redirecting to login page)
- 🔄 Season: 2024 (correct)

## Test Your Connection

After updating your cookies, run:
```bash
cd ff25/backend
node test-espn.cjs
```

## Why This Happens

ESPN cookies expire periodically for security. When they expire, ESPN redirects API requests to the login page instead of returning your league data.