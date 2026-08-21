/**
 * Helper to get today's Journal Page Name from the database
 */
async function getTodayPageName() {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const journalDay = parseInt(`${yyyy}${mm}${dd}`);

  const result = await logseq.DB.datascriptQuery(`
    [:find (pull ?p [:block/original-name])
     :where
     [?p :block/journal? true]
     [?p :block/journal-day ${journalDay}]]
  `);

  if (result && result.length > 0 && result[0].length > 0) {
    return result[0][0]['original-name'];
  }
  return null;
}

/**
 * Helper to find an existing heading on a page, or create it if missing
 */
async function findOrCreateHeading(pageName, headingText) {
  const pageBlocks = await logseq.Editor.getPageBlocksTree(pageName);
  
  // Search top-level blocks for the matching heading
  for (let block of pageBlocks) {
    if (block.content && block.content.startsWith(headingText)) {
      return block;
    }
  }
  
  // If not found, insert it at the bottom of the page
  return await logseq.Editor.insertBlock(pageName, headingText, { isPageBlock: true });
}

/**
 * Main Plugin Initialization
 */
async function main() {
  logseq.Editor.registerBlockContextMenuItem('Move to Today', async (e) => {
    const block = await logseq.Editor.getBlock(e.uuid);
    if (!block) return;

    // 1. Get today's page
    const todayPageName = await getTodayPageName();
    if (!todayPageName) {
      logseq.UI.showMsg("Please open today's journal first to initialize it.", "warning");
      return;
    }

    // 2. Climb the tree to find the immediate parent markdown header
    let headingText = null;
    let currentBlock = block;
    
    // SAFEGUARD ADDED: Ensure currentBlock exists before checking parent
    while (currentBlock && currentBlock.parent && currentBlock.parent.id) {
      currentBlock = await logseq.Editor.getBlock(currentBlock.parent.id);
      
      // If we hit the top of the tree (the page), break out safely
      if (!currentBlock) break;

      // Check if the parent block starts with Markdown heading syntax (#)
      if (currentBlock.content && /^#+\s/.test(currentBlock.content)) {
        headingText = currentBlock.content.split('\n')[0]; // Extract just the header line
        break;
      }
    }

    // 3. Move the block
    if (headingText) {
      // Bonus: Move under the resolved section
      const targetHeading = await findOrCreateHeading(todayPageName, headingText);
      await logseq.Editor.moveBlock(block.uuid, targetHeading.uuid, { children: true });
    } else {
      // Standard: Move to the bottom of today's page if no header is found
      const pageBlocks = await logseq.Editor.getPageBlocksTree(todayPageName);
      if (pageBlocks.length > 0) {
        const lastBlock = pageBlocks[pageBlocks.length - 1];
        await logseq.Editor.moveBlock(block.uuid, lastBlock.uuid, { sibling: true });
      } else {
        // Handle completely empty journal page
        const dummy = await logseq.Editor.insertBlock(todayPageName, "", { isPageBlock: true });
        await logseq.Editor.moveBlock(block.uuid, dummy.uuid, { sibling: true });
        await logseq.Editor.removeBlock(dummy.uuid);
      }
    }
    
    logseq.UI.showMsg("Block moved to Today!", "success");
  });
}

// Bootstrap the plugin
logseq.ready(main).catch(console.error);
