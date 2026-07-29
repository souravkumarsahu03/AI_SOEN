import * as ai from '../services/ai.service.js';


export const getResult = async (req, res) => {
    try {
        const prompt = req.query.prompt || req.body?.prompt;

        if (!prompt) {
            return res.status(400).json({ error: 'prompt is required' });
        }

        const result = await ai.generateResult(prompt);

        // generateResult always returns a JSON string.
        res.type('application/json').send(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}
