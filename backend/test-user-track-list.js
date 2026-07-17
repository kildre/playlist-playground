import { parsePlaylistPrompt } from "./services/openaiService.js";

// Test with the exact user input (with proper newlines)
const testPromptWithNewlines = `create a playlist based on these songs and artists:
Once Upon a Time in the West (Main Theme) – Ennio Morricone
Gnossienne No.1 – Erik Satie (performed by Alexandre Tharaud)
Comptine d'un autre été: L'après-midi – Yann Tiersen
Il Postino (Theme) – Luis Bacalov
Luna e Sandro – Nicola Piovani
La Valse d'Amélie – Yann Tiersen
Una Mattina – Ludovico Einaudi
Calling You – Jevetta Steele
La Dolce Vita (Main Theme) – Nino Rota
Sous le ciel de Paris – Édith Piaf
A Time for Us (from Romeo & Juliet) – Nino Rota
Les Feuilles Mortes (Autumn Leaves) – Yves Montand
Petite Fleur – Sidney Bechet
Águas de Março – Antônio Carlos Jobim & Elis Regina
Take Five – Dave Brubeck
Blue in Green – Miles Davis
Le Poinçonneur des Lilas – Serge Gainsbourg
La Chanson d'Hélène – Romy Schneider & Michel Piccoli
Por Una Cabeza – Carlos Gardel
Yumeji's Theme (from In the Mood for Love) – Shigeru Umebayashi
Chi Mai – Ennio Morricone
Clair de Lune – Claude Debussy
Barco Negro – Amália Rodrigues
Ne Me Quitte Pas – Jacques Brel
Walk on By – Isaac Hayes
Theme from Bullitt – Lalo Schifrin
O Leãozinho – Caetano Veloso
Spiegel im Spiegel – Arvo Pärt`;

// Test with the flattened version (what might happen if newlines are lost)
const testPromptFlattened = `create a playlist based on these songs and artisits: Once Upon a Time in the West (Main Theme) – Ennio Morricone Gnossienne No.1 – Erik Satie (performed by Alexandre Tharaud) Comptine d'un autre été: L'après-midi – Yann Tiersen Il Postino (Theme) – Luis Bacalov Luna e Sandro – Nicola Piovani La Valse d'Amélie – Yann Tiersen Una Mattina – Ludovico Einaudi Calling You – Jevetta Steele La Dolce Vita (Main Theme) – Nino Rota Sous le ciel de Paris – Édith Piaf A Time for Us (from Romeo & Juliet) – Nino Rota Les Feuilles Mortes (Autumn Leaves) – Yves Montand Petite Fleur – Sidney Bechet Águas de Março – Antônio Carlos Jobim & Elis Regina Take Five – Dave Brubeck Blue in Green – Miles Davis Le Poinçonneur des Lilas – Serge Gainsbourg La Chanson d'Hélène – Romy Schneider & Michel Piccoli Por Una Cabeza – Carlos Gardel Yumeji's Theme (from In the Mood for Love) – Shigeru Umebayashi Chi Mai – Ennio Morricone Clair de Lune – Claude Debussy Barco Negro – Amália Rodrigues Ne Me Quitte Pas – Jacques Brel Walk on By – Isaac Hayes Theme from Bullitt – Lalo Schifrin O Leãozinho – Caetano Veloso Spiegel im Spiegel – Arvo Pärt`;

const expectedArtists = [
  "Ennio Morricone",
  "Erik Satie",
  "Alexandre Tharaud",
  "Yann Tiersen",
  "Luis Bacalov",
  "Nicola Piovani",
  "Ludovico Einaudi",
  "Jevetta Steele",
  "Nino Rota",
  "Édith Piaf",
  "Yves Montand",
  "Sidney Bechet",
  "Antônio Carlos Jobim",
  "Elis Regina",
  "Dave Brubeck",
  "Miles Davis",
  "Serge Gainsbourg",
  "Romy Schneider",
  "Michel Piccoli",
  "Carlos Gardel",
  "Shigeru Umebayashi",
  "Claude Debussy",
  "Amália Rodrigues",
  "Jacques Brel",
  "Isaac Hayes",
  "Lalo Schifrin",
  "Caetano Veloso",
  "Arvo Pärt"
];

async function testParsing() {
  console.log("=" .repeat(80));
  console.log("TEST 1: With proper newlines");
  console.log("=" .repeat(80));
  
  try {
    const requirements1 = await parsePlaylistPrompt(testPromptWithNewlines);
    console.log("\nParsed requirements:");
    console.log(JSON.stringify(requirements1, null, 2));
    
    console.log(`\n✅ Success! Found ${requirements1.seedArtists?.length || 0} artists`);
    console.log(`Expected: ${expectedArtists.length} unique artists\n`);
    
    console.log("Artists extracted:");
    requirements1.seedArtists?.forEach((artist, i) => {
      const isExpected = expectedArtists.some(exp => 
        exp.toLowerCase().includes(artist.toLowerCase()) || 
        artist.toLowerCase().includes(exp.toLowerCase())
      );
      console.log(`  ${i + 1}. ${artist} ${isExpected ? '✓' : '⚠️ unexpected'}`);
    });
    
    // Check for missing artists
    const foundLower = requirements1.seedArtists?.map(a => a.toLowerCase()) || [];
    const missing = expectedArtists.filter(exp => 
      !foundLower.some(found => found.includes(exp.toLowerCase()) || exp.toLowerCase().includes(found))
    );
    
    if (missing.length > 0) {
      console.log("\n⚠️  Missing artists:");
      missing.forEach(artist => console.log(`  - ${artist}`));
    }
  } catch (error) {
    console.error("❌ Error:", error.message);
  }

  console.log("\n" + "=" .repeat(80));
  console.log("TEST 2: Flattened (no newlines - worst case)");
  console.log("=" .repeat(80));
  
  try {
    const requirements2 = await parsePlaylistPrompt(testPromptFlattened);
    console.log("\nParsed requirements:");
    console.log(JSON.stringify(requirements2, null, 2));
    
    console.log(`\n✅ Success! Found ${requirements2.seedArtists?.length || 0} artists`);
    console.log(`Expected: ${expectedArtists.length} unique artists\n`);
    
    console.log("Artists extracted:");
    requirements2.seedArtists?.forEach((artist, i) => {
      const isExpected = expectedArtists.some(exp => 
        exp.toLowerCase().includes(artist.toLowerCase()) || 
        artist.toLowerCase().includes(exp.toLowerCase())
      );
      console.log(`  ${i + 1}. ${artist} ${isExpected ? '✓' : '⚠️ unexpected'}`);
    });
    
    // Check for missing artists
    const foundLower = requirements2.seedArtists?.map(a => a.toLowerCase()) || [];
    const missing = expectedArtists.filter(exp => 
      !foundLower.some(found => found.includes(exp.toLowerCase()) || exp.toLowerCase().includes(found))
    );
    
    if (missing.length > 0) {
      console.log("\n⚠️  Missing artists:");
      missing.forEach(artist => console.log(`  - ${artist}`));
    }
  } catch (error) {
    console.error("❌ Error:", error.message);
  }
}

testParsing();
