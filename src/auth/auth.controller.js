export function createAuthController(service) {
  return {
    register: async (req, res) => {
      const result = await service.register(req.body);
      res.status(201).json(result);
    },
    login: async (req, res) => {
      const result = await service.login(req.body);
      res.json(result);
    },
    me: async (req, res) => {
      const user = await service.getCurrentUser(req.auth.id);
      res.json({ user });
    },
  };
}