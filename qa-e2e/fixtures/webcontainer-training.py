import torch
from torch import nn
from peft import LoraConfig, get_peft_model
torch.manual_seed(17)
class Projection(nn.Module):
    def __init__(self):
        super().__init__()
        self.embed_tokens = nn.Linear(8, rows, bias=False)
        self.embed_tokens.weight = nn.Parameter(torch.tensor(weights).reshape(rows, 8))
    def forward(self, hidden):
        return self.embed_tokens(hidden)
model = get_peft_model(Projection(), LoraConfig(r=2, lora_alpha=4, target_modules=["embed_tokens"]))
optimizer = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=0.02)
for step in range(2):
    optimizer.zero_grad()
    model(torch.ones(1, 8)).sum().backward()
    optimizer.step()
model.save_pretrained(checkpoint_dir)
