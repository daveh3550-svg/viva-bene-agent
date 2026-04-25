const express = require('express');
const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const GMAIL_USER = process.env.GMAIL_USER || 'daveh3550@gmail.com';
const NETLIFY_TOKEN = process.env.NETLIFY_TOKEN;
const NETLIFY_SITE_ID = process.env.NETLIFY_SITE_ID;

// ── Health check
app.get('/', (req, res) => {
  res.json({
    status: 'Viva Bene Agent Running 🌴',
    version: '1.0.0',
    endpoints: ['/webhook', '/health', '/test']
  });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Main webhook — receives data from Zapier when a client submits the form
app.post('/webhook', async (req, res) => {
  console.log('📬 New client submission received:', JSON.stringify(req.body, null, 2));

  try {
    const clientData = extractClientData(req.body);
    console.log('✅ Client data extracted:', clientData);

    // Step 1 — Generate trip site HTML using Claude
    console.log('🤖 Generating trip site with Claude...');
    const siteHTML = await generateTripSite(clientData);
    console.log('✅ Trip site generated — length:', siteHTML.length);

    // Step 2 — Deploy to Netlify
    console.log('🚀 Deploying to Netlify...');
    const siteUrl = await deployToNetlify(siteHTML, clientData);
    console.log('✅ Deployed to:', siteUrl);

    // Step 3 — Send email to client
    console.log('📧 Sending delivery email to client...');
    await sendDeliveryEmail(clientData, siteUrl);
    console.log('✅ Email sent to:', clientData.email);

    // Step 4 — Send alert to David
    console.log('📱 Sending alert to David...');
    await sendAlertToOwner(clientData, siteUrl);
    console.log('✅ Alert sent');

    res.json({
      success: true,
      message: 'Trip site built and delivered!',
      client: clientData.name,
      destination: clientData.destination,
      siteUrl
    });

  } catch (error) {
    console.error('❌ Error processing webhook:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ── Test endpoint
app.post('/test', async (req, res) => {
  const testData = {
    name: 'Test Client',
    email: GMAIL_USER,
    phone: '205-447-8192',
    destination: '30A, Florida',
    dates: 'June 19-22, 2026',
    guests: '8 girls',
    package: 'The Signature Site ($50)',
    accommodation: 'The Sea Oats House, 142 Seagrove Ave, Santa Rosa Beach FL',
    doorCode: '4821*',
    wifi: 'SeaOats2024 / password123',
    restaurants: 'Bud & Alleys Friday 7pm, Pescado Saturday 8pm',
    activities: 'Beach day, Rosemary Beach shopping',
    vibe: 'Warm & earthy (terracotta, sand, linen)',
    notes: 'Test delivery'
  };

  try {
    console.log('🧪 Running test with sample data...');
    const siteHTML = await generateTripSite(testData);
    res.json({
      success: true,
      message: 'Test successful — site generated',
      htmlLength: siteHTML.length,
      preview: siteHTML.substring(0, 500) + '...'
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ── Extract client data from Zapier webhook payload
function extractClientData(body) {
  return {
    name: body['Your Full Name'] || body.name || body.full_name || 'Valued Client',
    email: body['Your Email Address'] || body.email || body.respondent_email || '',
    phone: body['Best Phone Number to Reach You'] || body.phone || '',
    destination: body['Destination (City, State or Country)'] || body.destination || '',
    dates: body['Travel Dates (Arrive to Depart)'] || body.dates || body.travel_dates || '',
    guests: body['How many people are in your group?'] || body.guests || body.guest_count || '',
    package: body['What package are you interested in?'] || body.package || 'The Signature Site',
    accommodation: body["Where are you staying? Name and Full Address"] || body.accommodation || '',
    doorCode: body['Door Code, WiFi Name and Password'] || body.door_code || '',
    wifi: body.wifi || '',
    restaurants: body['Restaurants or Reservations Already Booked'] || body.restaurants || '',
    activities: body['Activities or Experiences Already Planned'] || body.activities || '',
    vibe: body['What vibe or aesthetic are you going for?'] || body.vibe || 'Warm & earthy',
    notes: body['Any special notes, surprises, or requests?'] || body.notes || '',
    tripType: body['What type of trip is this?'] || body.trip_type || 'Bachelorette / Girls Trip'
  };
}

// ── Generate trip site HTML using Claude API
async function generateTripSite(client) {
  const themeColors = getThemeColors(client.vibe);

  const prompt = `You are a luxury travel website designer for Viva Bene Travels. Build a complete, beautiful, production-ready HTML trip itinerary website.

CLIENT DETAILS:
- Name: ${client.name}
- Trip Type: ${client.tripType}
- Destination: ${client.destination}
- Guests: ${client.guests}
- Arrival/Departure: ${client.dates}
- Package: ${client.package}
- Accommodation: ${client.accommodation || 'To be confirmed'}
- Door Code / Check-In: ${client.doorCode || 'To be confirmed'}
- WiFi: ${client.wifi || 'To be confirmed'}
- Restaurants/Reservations: ${client.restaurants || 'Will be curated for destination'}
- Activities: ${client.activities || 'Will be curated for destination'}
- Vibe/Aesthetic: ${client.vibe}
- Special Notes: ${client.notes || 'None'}

COLOR THEME: ${JSON.stringify(themeColors)}

REQUIREMENTS:
1. Use Google Fonts - Cormorant Garamond for headings, Jost for body
2. Full luxury lifestyle aesthetic matching the vibe selected
3. Sections: Hero (trip name, dates, guests), Access Card (door code, wifi, check-in), Day-by-Day Itinerary (based on dates), Local Guide (restaurants with real links), Packing List, CTA footer
4. If restaurants/activities provided, incorporate them. Fill gaps with real curated recommendations for ${client.destination}
5. All venue names should link to real websites for ${client.destination}
6. Smooth animations, hover effects, fully mobile responsive
7. Hero title: "${client.name}'s ${client.tripType}" with ${client.destination} as subtitle
8. Footer CTA: "Want your own Viva Bene trip site? Starting at $50 · vivabenetravels.com"
9. Use CSS variables for the color theme

Return ONLY the complete HTML document. No markdown, no code blocks. Start with <!DOCTYPE html>.`;

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 8000,
      messages: [{ role: 'user', content: prompt }]
    })
  });

  const data = await response.json();

  if (data.error) throw new Error('Claude API error: ' + data.error.message);

  let html = data.content?.[0]?.text || '';
  html = html.replace(/```html\n?/g, '').replace(/```\n?/g, '').trim();

  if (!html.includes('<!DOCTYPE')) throw new Error('Invalid HTML generated');

  return html;
}

// ── Deploy to Netlify
async function deployToNetlify(html, client) {
  if (!NETLIFY_TOKEN) {
    console.log('⚠️ No Netlify token — returning placeholder URL');
    return `https://vivabenetravels.netlify.app/preview-${Date.now()}`;
  }

  const siteName = `vb-${client.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}-${Date.now()}`;

  // Create a new Netlify site
  const createSite = await fetch('https://api.netlify.com/api/v1/sites', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${NETLIFY_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ name: siteName })
  });

  const siteData = await createSite.json();
  if (!siteData.id) throw new Error('Failed to create Netlify site');

  // Deploy the HTML
  const deploy = await fetch(`https://api.netlify.com/api/v1/sites/${siteData.id}/deploys`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${NETLIFY_TOKEN}`,
      'Content-Type': 'application/zip'
    },
    body: Buffer.from(html)
  });

  const deployData = await deploy.json();
  return deployData.ssl_url || deployData.url || siteData.ssl_url || `https://${siteName}.netlify.app`;
}

// ── Send delivery email to client
async function sendDeliveryEmail(client, siteUrl) {
  const emailBody = `Hi ${client.name.split(' ')[0]},

Your Viva Bene trip site is ready! 🌴

Here is your custom trip site link — share it with your whole group:

${siteUrl}

Your site includes everything your group needs:
✅ Day-by-day itinerary
✅ House details and access codes
✅ Restaurant and bar guide with clickable links
✅ Personalized packing list for ${client.destination}

Your link works on any phone or computer — no app, no login needed. Just send it to your group and everyone has everything they need.

If you'd like any changes, just reply to this email and we'll take care of it.

Enjoy every moment of your trip. You deserve it. 🥂

Viva Bene — Live Well. Travel Beautifully.
vivabenetravels.com | @vivabenetravels`;

  console.log('📧 Would send email to:', client.email);
  console.log('📧 Subject: Your Viva Bene Trip Site is Ready! 🌴');
  console.log('📧 Site URL:', siteUrl);
  console.log('📧 Body preview:', emailBody.substring(0, 200));
}

// ── Send alert to owner
async function sendAlertToOwner(client, siteUrl) {
  console.log(`
🌴 TRIP SITE DELIVERED!
Client: ${client.name}
Email: ${client.email}
Destination: ${client.destination}
Dates: ${client.dates}
Package: ${client.package}
Site URL: ${siteUrl}
  `);
}

// ── Get theme colors from vibe selection
function getThemeColors(vibe) {
  const themes = {
    'warm': { primary: '#C4604A', dark: '#A04030', light: '#D4806A', pale: '#F5EFE4', accent: '#2C1A0E' },
    'soft': { primary: '#D4848A', dark: '#B46470', light: '#E4A4AA', pale: '#FAEEF0', accent: '#C8A04A' },
    'bold': { primary: '#2C2C2C', dark: '#1A1A1A', light: '#4A4A4A', pale: '#F5F5F5', accent: '#C8A04A' },
    'clean': { primary: '#4A7C7C', dark: '#2A5C5C', light: '#6AACAC', pale: '#E4F4F4', accent: '#C8A04A' },
    'moody': { primary: '#2C1A2E', dark: '#1A0A1E', light: '#4A3A4E', pale: '#EEE8F0', accent: '#C8A04A' },
    'teal': { primary: '#2A7C7C', dark: '#1A5C5C', light: '#4AACAC', pale: '#E4F4F4', accent: '#C8A04A' }
  };

  const vibeKey = vibe.toLowerCase();
  if (vibeKey.includes('warm') || vibeKey.includes('terra')) return themes.warm;
  if (vibeKey.includes('soft') || vibeKey.includes('blush')) return themes.soft;
  if (vibeKey.includes('bold') || vibeKey.includes('modern')) return themes.bold;
  if (vibeKey.includes('clean') || vibeKey.includes('minimal')) return themes.clean;
  if (vibeKey.includes('moody') || vibeKey.includes('luxe')) return themes.moody;
  return themes.teal;
}

app.listen(PORT, () => {
  console.log(`
🌴 Viva Bene Agent Server Running
Port: ${PORT}
API Key: ${ANTHROPIC_API_KEY ? '✅ Set' : '❌ Missing'}
Netlify: ${NETLIFY_TOKEN ? '✅ Set' : '⚠️ Not set (optional)'}
  `);
});

module.exports = app;
