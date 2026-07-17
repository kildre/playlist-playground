import { parsePlaylistPrompt } from "./services/openaiService.js";

const testPrompt = `make a playlist based on these songs:
La Ritournelle (Instrumental) - Sébastien Tellier
Monte Carlo - Saint Privat
Une Very Stylish Fille (Instrumental) - Dimitri from Paris
Côte d'Azur - Hôtel Costes
Le Soleil Est Près de Moi - Air
Breathe (Instrumental) - Télépopmusik
Rue de Rennes - Stéphane Pompougnac
J'ai Dormi Sous L'eau (Instrumental) - Air
Sunday Drive - Charles Schillings
Belleville Rendez-vous (Instrumental) - M
Night Over Manaus - Boozoo Bajou
Pont des Arts - De-Phazz
Play It Cool - Llorca
The French Riviera - Jean Mare
Le Femme d'Argent (Instrumental) - Air
Paris - Gotan Project
Les Nuits - Nightmares on Wax
Lounge Lizard - Kruder & Dorfmeister
Le Swing du Chateau - Bart & Baker
Softly - Stéphane Pompougnac
Relaxin' With Cherry - Kid Loco
Libertango (Instrumental) - Gotan Project
Bossa Per Due (Instrumental) - Nicola Conte
Café de Flore (Instrumental) - Doctor Rockit
Lazy Sunday - Deja-Move
Sunset at Café Del Mar - Rue du Soleil
Subzero - Alif Tree
Autumn Leaves (Instrumental Jazz Mix) - I:Cube
Tranquilizer - Thievery Corporation
Fleur Blanche - Waldeck
Easy Tempo - DJ Cam
Espionnage - Troublemakers
Love and Happiness - Moodorama
Paris in the Spring - Nova Nova
Night Lights - Monte La Rue
Nuages - Django Reinhardt
Riviera - Yonderboi
Rain Waltz - Guts
Slow Motion - Telepopmusik
Organza - Llorca
Fleur de Sel - Jazzamor
Nuits Blanches - Dax Riders
Le Temps de l'Amour (Lounge Remix) - Lounge da Paname
Riviera Memories - Stéphane Pompougnac
Musique Pour 3 Femmes Enceintes - Sébastien Tellier
L'Hotel - Pink Martini
Air France - Dax Riders
Ballade de Paris - Bar Lounge Classics
Le Parfum - Chris Coco
Night Walk in Montmartre - Thievery Corporation`;

async function testParsing() {
  console.log("Testing track list parsing...\n");
  console.log("Prompt:", testPrompt.substring(0, 200) + "...\n");
  
  try {
    const requirements = await parsePlaylistPrompt(testPrompt);
    console.log("Parsed requirements:");
    console.log(JSON.stringify(requirements, null, 2));
    
    console.log("\n✅ Success! Found", requirements.seedArtists?.length || 0, "artists");
    console.log("\nArtists extracted:");
    requirements.seedArtists?.forEach((artist, i) => {
      console.log(`  ${i + 1}. ${artist}`);
    });
  } catch (error) {
    console.error("❌ Error:", error.message);
    console.error(error);
  }
}

testParsing();
